# Iranian streaming apps for Samsung TVs

**[راهنمای کامل فارسی](README.fa.md)**

Small apps for Filimo, Filmnet, Namava, Gapfilm, Aparat, Aparat Sport, Football 360 and Iranian weather, and the exact steps to put them on a Samsung TV from a computer. Our 2021 TV needed no Samsung account.

| App | What it is | Checked on a real TV |
| --- | --- | --- |
| Filimo | Opens Filimo's own TV website | Loads. Filimo's servers sometimes answer "Error 503"; close the app and open it again |
| Filmnet | Opens Filmnet's own TV website | Loads, arrow keys work |
| Namava | Opens Namava's own TV website | Loads, arrow keys work |
| Aparat | Opens Aparat's own TV website | Loads, shows its QR sign-in |
| Gapfilm | Opens Gapfilm's own TV website | Loads; arrows, OK and Back work |
| Football 360 | Opens Football 360's own TV website | Loads, arrows and Back work, a video played without signing in |
| Aparat Sport | Its own app: live matches, today's games, replays | Live and replays play in 1080p, no sign-in |
| Weather Iran | Its own app: weather, six-day forecast and prayer times for 18 Iranian cities | Works, including changing the city |

Tested on one TV: a Samsung Q60A from 2021 (Tizen 6.0). Signing in and playing films has not been tested in Filimo, Filmnet, Namava, Aparat and Gapfilm. You need your own account or subscription for them.

This is not made by or connected to any of these services. Their names and logos belong to them; the logos are downloaded from their websites when you build, and are not stored in this repo.

## What you need

- A Samsung TV from about 2019 or newer (Tizen 5.0 or later). TVs from 2023 on (Tizen 7 or later) need a Samsung account for signing, see [below](#if-something-goes-wrong).
- A Mac, Windows or Linux computer on the same network as the TV.
- About 15 minutes.

## Step 1: Turn on developer mode on the TV

1. Find your **computer's** IP address. On a Mac: System Settings, Network, your connection, Details. On Windows: run `ipconfig`. It looks like `192.168.1.20`.
2. On the TV press Home and open **Apps**.
3. With the remote, type `12345`. If your remote has no number buttons, press the button marked `123` to show them on screen.
4. Switch **Developer mode** to **On**, and enter your computer's IP address as **Host PC IP**. Press OK.
5. Hold the remote's power button until the TV switches off and starts again with the Samsung logo.

Only the computer at that address can now install apps on the TV.

Find the **TV's** IP address too: Settings, General, Network, Network Status, IP Settings. The rest of this guide uses `TV_IP` for it.

## Step 2: Get the installer

[Apps2Samsung](https://github.com/Apps2Samsung/Apps2Samsung) signs the apps and sends them to the TV. From its [releases page](https://github.com/Apps2Samsung/Apps2Samsung/releases) download the file starting with `Apps2Samsung.Cli` that matches your computer, and unpack it. This guide was written with version 3.3.1.

On a Mac, allow the downloaded program to run (once):

```bash
xattr -d com.apple.quarantine apps2samsung-cli
```

On Windows, write `apps2samsung-cli.exe` instead of `./apps2samsung-cli` in the commands below.

Check that it can see the TV:

```bash
./apps2samsung-cli tv TV_IP
```

It should say `ready` and `developer mode on`.

## Step 3: Get the apps

**Ready-made:** download the `.wgt` files from this repo's [Releases](../../releases). Their tiles show the service's name as text, except Weather Iran, which has its own picture.

**Or build them yourself,** which gives you tiles with the real logos. You need Python 3.8 or newer and Google Chrome:

```bash
python3 build.py
```

The finished files are in the `unsigned` folder.

## Step 4: Install

Run this once for each app, from the folder that contains `apps2samsung-cli`:

```bash
./apps2samsung-cli install path/to/Filimo.wgt --tv TV_IP --tizen-cert public --data-dir signing
```

- `--tizen-cert public` signs the app with a certificate made on your computer, so no Samsung account is needed.
- `--data-dir signing` keeps that certificate in a folder called `signing`. **Keep this folder and never share it.** The TV only accepts an update that is signed with the same certificate.

It ends with `Installed Filimo on TV_IP`.

## Step 5: Use them

The new apps are at the end of the **Apps** screen. To keep one on the home screen, highlight it, hold OK and choose **Add to Home**.

In every app the arrows move, OK opens what is highlighted, and Back goes back. If Back doesn't close an app, press Home.

| App | How to use it |
| --- | --- |
| Filimo, Filmnet, Namava, Gapfilm | Follow the sign-in on the screen with your own account, then choose a film. Films may need a subscription |
| Aparat | Scan the QR code with your phone to sign in |
| Aparat Sport | No sign-in. The rows are: live now, today's games, football videos, other sports. While a video plays, OK pauses, left and right skip 30 seconds in replays, and Back returns to the list |
| Football 360 | Choose a programme or video and press OK. The one we tried needed no sign-in |
| Weather Iran | Left and right change the city, OK refreshes. The next prayer time is highlighted, and the app remembers your city |

## Updating and removing

- **Update:** raise `VERSION` in `build.py`, build, and install again with the same `signing` folder. Your sign-ins should stay.
- **Remove one of these apps:** `./apps2samsung-cli uninstall FilimoWeb1.Filimo --tv TV_IP --data-dir signing`, or use the TV as below.
- **Remove apps that came from Samsung's store:** only the remote can do this. Home, **Apps**, **Settings** (the gear at the top right), pick the app, **Delete**.
- **See which apps you never open:** `python3 tools/tv.py TV_IP apps` lists how often each app has been opened.

Don't remove Samsung's own system packages to "clean up" the TV. [Another Q60A was left unusable](https://github.com/bondesio/qe75q60aa-root-research/issues/1) after a clean-up like that.

## If something goes wrong

| What you see | What to do |
| --- | --- |
| The installer can't reach the TV | Check that Host PC IP is still your computer's address (it can change), and that the TV was restarted after you set it. The TV accepts one connection at a time, so close other installers |
| `install failed[118]` | The TV refused the certificate. TVs from 2023 on need a certificate made with a Samsung account instead of `--tizen-cert public`. Apps2Samsung's own guide explains how |
| Filimo shows Error 503 | Filimo's servers are busy. Close the app and open it again |
| An app opens to a black page | The website may use newer code than your TV understands. Look at the errors with `python3 tools/tv.py TV_IP look FilimoWeb1.Filimo` |
| The tile still shows an old picture | Hold the power button until the TV restarts |

**Certificates and 1 January 2027:** the Tizen certificate authority behind `--tizen-cert public` expires that day. Installed apps are expected to keep working, but this isn't confirmed. New installs may need the newer certificates (`--tizen-chain new`) or a Samsung account. There is a [discussion here](https://github.com/simbasjungles/free-my-tv/issues/597).

## Add another service

Many services have a website made for TVs, often at an address like `tv.example.com`.

1. Try the address on your TV first. This opens it inside an app you already installed and lists any errors:
   ```bash
   python3 tools/tv.py TV_IP sites AparatWeb1.Aparat https://tv.example.com/
   ```
2. If it works, add a line to `APPS` in `build.py`, or to your own `apps.local.json`, which git ignores:
   ```json
   [
     ["ExampleWb1", "Example", "نمونه", "https://tv.example.com/", "#000000", "#ffffff", "https://example.com/logo-512.png", "contain"]
   ]
   ```
   The first value must be exactly 10 letters or digits and must never change once the app is installed.
3. Build and install it as above.

### What we learned the hard way

- **Test on the TV, not only in a computer's browser.** The TV blocks scripts and styles written inside an HTML page, which a computer's browser allows. That gave us a black screen.
- **"Running" doesn't mean "working".** The TV reports an app as running even when it shows nothing. `tools/tv.py` reads the page itself.
- **Old browser engine.** Tizen 6.0 is based on Chrome 76, so code using `?.` or `??` stops the page. That is why Aparat Sport's website stays black on this TV, and why `src/aparatsport` is an app of its own.
- **Pages that slide sideways.** If anything sticks out on the left of a right-to-left page, this TV can show the whole page shifted. Setting `direction: ltr` on `html` and `body`, and `direction: rtl` on the content inside, stops it.
- **Key names.** Some websites read a key's name instead of its number, so test with both. `tools/tv.py` sends both.
- **Live video.** This TV's player could not open Aparat Sport's list of qualities, but plays each quality directly. The app picks the best one and steps down if the connection is slow.

Aparat Sport uses the same public addresses as the service's website. They aren't documented, so the app can stop working if the website changes.

## Also useful

- [TizenBrew](https://github.com/reisxd/TizenBrew) with [TizenTube](https://github.com/reisxd/TizenTube): YouTube without ads. After installing it, change Host PC IP to `127.0.0.1` and restart the TV. Do this last, because your computer can't install apps while it is set that way.
- [Free My TV](https://github.com/simbasjungles/free-my-tv): a fast home screen without ads.

Apps2Samsung lists both in its catalogue: `./apps2samsung-cli catalog TizenBrew`.

## What's in this repo

| Path | What it does |
| --- | --- |
| `build.py` | Builds one app per service |
| `src/launcher.js` | The start page of the website apps: checks the connection, then opens the site |
| `src/aparatsport/` | The Aparat Sport app |
| `src/weatheriran/` | The weather and prayer times app. Data: [Open-Meteo](https://open-meteo.com) (CC BY 4.0) and [AlAdhan](https://aladhan.com) |
| `tools/tv.py` | Lists the TV's apps, reads errors from your own apps, and presses remote keys for testing |
