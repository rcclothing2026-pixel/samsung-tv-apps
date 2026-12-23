#!/usr/bin/env python3
"""Looks inside a Samsung TV in developer mode, over its debug port (26101). Python 3.8+, no packages needed.

  python3 tools/tv.py <tv-ip> apps                          every app: how often it was opened, when it was installed
  python3 tools/tv.py <tv-ip> look <app-id>                 open one of your apps, then print its page state and errors
  python3 tools/tv.py <tv-ip> keys <app-id> 5 down ok 8     press remote keys; a number waits that many seconds and reports
  python3 tools/tv.py <tv-ip> sites <app-id> <url> [<url>]  open websites inside one of your apps, to see if the TV can run them

<app-id> looks like FilimoWeb1.Filimo. Only apps you installed yourself can be opened for inspection, not store apps.
The TV must have developer mode on, with this computer's address as Host PC IP, and accepts one connection at a time.
"""
import asyncio, base64, json, os, re, struct, sys

CMD = {k: struct.unpack('<I', k.encode())[0] for k in ('CNXN', 'OPEN', 'OKAY', 'CLSE', 'WRTE')}
KEYS = {'ok': 13, 'back': 10009, 'up': 38, 'down': 40, 'left': 37, 'right': 39, 'play': 415, 'pause': 19, 'stop': 413}
NAMES = {'ok': 'Enter', 'back': 'XF86Back', 'up': 'ArrowUp', 'down': 'ArrowDown', 'left': 'ArrowLeft', 'right': 'ArrowRight',
         'play': 'MediaPlay', 'pause': 'MediaPause', 'stop': 'MediaStop'}


class Sdb:
    """The small part of Samsung's debug protocol that is needed here: shell commands and forwarded ports."""
    async def connect(self, ip):
        self.reader, self.writer = await asyncio.wait_for(asyncio.open_connection(ip, 26101), 6)
        self.count, self.streams, self.ready = 0, {}, asyncio.Event()
        self.send('CNXN', 0x01000000, 4096, b'host::\0')
        self.task = asyncio.create_task(self.receive())
        await asyncio.wait_for(self.ready.wait(), 6)

    def send(self, cmd, a, b, data=b''):
        self.writer.write(struct.pack('<6I', CMD[cmd], a, b, len(data), sum(data) & 0xffffffff, CMD[cmd] ^ 0xffffffff) + data)

    async def receive(self):
        try:
            while True:
                cmd, a, b, size, _, _ = struct.unpack('<6I', await self.reader.readexactly(24))
                data = await self.reader.readexactly(size) if size else b''
                stream = self.streams.get(b)
                if cmd == CMD['CNXN']: self.ready.set()
                elif not stream: continue
                elif cmd == CMD['OKAY']: stream['remote'] = a; stream['ok'].set()
                elif cmd == CMD['WRTE']: self.send('OKAY', b, a); stream['in'].put_nowait(data)
                elif cmd == CMD['CLSE']: stream['in'].put_nowait(None); stream['ok'].set()
        except (asyncio.IncompleteReadError, ConnectionError):
            for stream in self.streams.values(): stream['in'].put_nowait(None)

    async def open(self, service):
        self.count += 1
        self.streams[self.count] = {'in': asyncio.Queue(), 'ok': asyncio.Event(), 'remote': 0}
        self.send('OPEN', self.count, 0, service.encode() + b'\0')
        await asyncio.wait_for(self.streams[self.count]['ok'].wait(), 8)
        return self.count

    async def write(self, i, data):
        stream = self.streams[i]
        for at in range(0, len(data), 4000):
            stream['ok'].clear(); self.send('WRTE', i, stream['remote'], data[at:at + 4000])
            await asyncio.wait_for(stream['ok'].wait(), 8)

    async def shell(self, command, wait=10):
        i, out = await self.open('shell:' + command), b''
        try:
            while True:
                data = await asyncio.wait_for(self.streams[i]['in'].get(), wait)
                if data is None: break
                out += data
        except asyncio.TimeoutError: pass
        return out.decode('utf8', 'replace')


class Page:
    """The TV's web inspector for one app: a WebSocket through the debug connection."""
    async def connect(self, sdb, app):
        self.sdb, self.next, self.buffer, self.waiting, self.events = sdb, 0, b'', {}, []
        await sdb.shell(f'0 was_kill {app}', 4)                # it only opens for inspection if it was closed first
        await asyncio.sleep(1.5)
        started = await sdb.shell(f'0 debug {app}', 20)
        port = re.search(r'port:\s*(\d+)', started)
        if not port: sys.exit(f'The TV did not open {app} for inspection: {started.strip() or "no answer"}')
        self.port = int(port.group(1)); await asyncio.sleep(1)
        body = await self.request('/json', 'Connection: close\r\n')
        path = '/' + json.loads(body)[0]['webSocketDebuggerUrl'].split('/', 3)[3]
        key = base64.b64encode(os.urandom(16)).decode()
        await self.request(path, f'Upgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n', True)
        self.task = asyncio.create_task(self.receive())
        for domain in ('Runtime', 'Network', 'Log', 'Page'): await self.call(domain + '.enable')

    async def request(self, path, headers, keep=False):
        self.stream = await self.sdb.open(f'tcp:{self.port}')
        await self.sdb.write(self.stream, f'GET {path} HTTP/1.1\r\nHost: 127.0.0.1:{self.port}\r\n{headers}\r\n'.encode())
        data = b''
        while True:
            head, split, body = data.partition(b'\r\n\r\n')
            size = re.search(rb'Content-Length: ?(\d+)', head, re.I)
            if split and (keep or (size and len(body) >= int(size.group(1)))): break
            more = await asyncio.wait_for(self.sdb.streams[self.stream]['in'].get(), 6)
            if more is None: break
            data += more
        if keep: self.buffer = body
        return body

    async def take(self, size):
        while len(self.buffer) < size:
            data = await self.sdb.streams[self.stream]['in'].get()
            if data is None: raise EOFError
            self.buffer += data
        out, self.buffer = self.buffer[:size], self.buffer[size:]
        return out

    async def receive(self):
        message = b''
        try:
            while True:
                first, second = await self.take(2)
                size = second & 127
                if size == 126: size = struct.unpack('>H', await self.take(2))[0]
                elif size == 127: size = struct.unpack('>Q', await self.take(8))[0]
                message += await self.take(size)
                if not first & 128: continue
                if first & 15 in (0, 1):
                    m = json.loads(message)
                    if m.get('id') in self.waiting: self.waiting.pop(m['id']).set_result(m.get('result', m))
                    elif 'method' in m: self.events.append(m)
                message = b''
        except EOFError: pass

    async def call(self, method, **params):
        self.next += 1
        data, mask = json.dumps({'id': self.next, 'method': method, 'params': params}).encode(), os.urandom(4)
        head = b'\x81' + (bytes([128 | len(data)]) if len(data) < 126 else b'\xfe' + struct.pack('>H', len(data))) + mask
        answer = self.waiting[self.next] = asyncio.get_running_loop().create_future()
        await self.sdb.write(self.stream, head + bytes(c ^ mask[i % 4] for i, c in enumerate(data)))
        return await asyncio.wait_for(answer, 12)

    async def press(self, key):
        for kind in ('rawKeyDown', 'keyUp'): await self.call('Input.dispatchKeyEvent', type=kind, windowsVirtualKeyCode=KEYS[key], key=NAMES[key], code=NAMES[key])

    async def state(self):
        script = '''JSON.stringify({url:location.href,text:document.body?document.body.innerText.length:0,
          pictures:[].filter.call(document.images,function(i){return i.naturalWidth}).length+"/"+document.images.length,
          focus:document.activeElement.tagName+"."+String(document.activeElement.className).slice(0,30),
          video:[].map.call(document.querySelectorAll("video"),function(v){return (v.paused?"paused":"playing")+" at "+v.currentTime.toFixed(1)+"s "
            +v.videoWidth+"x"+v.videoHeight+(v.error?" error "+v.error.message:"")})})'''
        return (await self.call('Runtime.evaluate', expression=script)).get('result', {}).get('value')

    def problems(self):
        out = []
        for e in self.events:
            p = e['params']
            if e['method'] == 'Runtime.exceptionThrown':
                d = p['exceptionDetails']; out.append('error: ' + (d.get('exception', {}).get('description') or d.get('text', ''))[:200] + ' in ' + str(d.get('url', ''))[-60:])
            elif e['method'] == 'Log.entryAdded' and p['entry']['level'] == 'error': out.append('log: ' + p['entry']['text'][:200])
            elif e['method'] == 'Network.responseReceived' and p['response']['status'] >= 400: out.append(f"HTTP {p['response']['status']}: {p['response']['url'][:120]}")
        self.events.clear()
        return list(dict.fromkeys(out))[:12]


async def apps(sdb):
    found = []
    for line in (await sdb.shell('0 vd_applist', 6)).splitlines():
        m = re.match(r'-+([a-z_]+)(?:\([^)]*\))?\s*=(.*?)-*$', line.strip())
        if m and m.group(1) == 'app_id': found.append({})
        if m and found: found[-1][m.group(1)] = m.group(2)
    print(f'{"opened":>7}  {"installed":11} {"app":32} id')
    for a in sorted(found, key=lambda a: int(a.get('use_count') or 0)):
        print(f'{a.get("use_count", "?"):>7}  {a.get("install_date", "")[:10]:11} {a.get("app_title", "")[:31]:32} {a.get("app_tizen_id", "")}')


async def main(ip, action, app=None, *rest):
    sdb = Sdb()
    try: await sdb.connect(ip)
    except (OSError, asyncio.TimeoutError):
        sys.exit("The TV did not answer. Check developer mode, that Host PC IP is this computer's address, and that nothing else is connected.")
    if action == 'apps': return await apps(sdb)
    page = Page(); await page.connect(sdb, app)
    if action == 'look':
        await asyncio.sleep(12); print(await page.state())
    elif action == 'keys':
        for step in rest:
            if step in KEYS:
                try: await page.press(step); await asyncio.sleep(.3)
                except asyncio.TimeoutError: print('the app closed' if step == 'back' else f'no answer after {step}, the app may have closed'); break
            else: await asyncio.sleep(float(step)); print(f'after {step}s', await page.state())
    elif action == 'sites':
        for url in rest:
            await page.call('Page.navigate', url=url); await asyncio.sleep(9)
            print(await page.state()); print(*('  ' + p for p in page.problems()), sep='\n')
    print(*page.problems(), sep='\n')

if __name__ == '__main__':
    ok = len(sys.argv) >= 3 and sys.argv[2] in ('apps', 'look', 'keys', 'sites') and (sys.argv[2] == 'apps' or len(sys.argv) > 3)
    asyncio.run(main(*sys.argv[1:])) if ok else sys.exit(__doc__)
