# Testing

`tests/run.sh` starts the real shell in a fake PC and uses everything in it. Run it before you share a change.

```sh
tests/run.sh             # all tests, takes some minutes
tests/run.sh themes      # only tests/areas/themes.ts
tests/run.sh customize   # an area with exactly this name, or else all with it in their name
```

You need `bubblewrap`, `cpio`, `lua`, `node`, `npm`, `python` with `dbus`, and everything that the shell needs. Start it inside
Hyprland. The first run downloads two small tools into `~/.cache/ags-shell-tests`.

## The fake PC

Nothing in there can reach your PC or your files. It has:

- a home folder, a screen, windows and a music player of its own, and no internet
- devices that only exist as software: Wi-Fi, VPN, Bluetooth, a battery, fans (`tests/pc/devices.py`)
- an AI and a few websites that always answer the same (`tests/pc/web.py`)
- a small disk at `/small`, which is soon full and has no trash
- programs that only write down how they were called (`tests/pc/programs/stub`), such as `systemctl`

Each file in `tests/areas/` gets a fake PC of its own. A script with the same name in `tests/pc/areas/` changes it before
the shell starts. For example, `other-pc.sh` takes away the battery and most programs, and `install.sh` prepares the
installer for running as if it was on other distributions.

## What you get

It lists the tests that failed and the errors that the shell wrote, and ends with the number of functions and cases that were used.
More is in `/tmp/ags-shell-tests/out`:

- `not-run.txt`: all functions that no test used
- `not-tested.txt`: what never happened inside of the others, such as an error, or an `if` that was never false. The
  functions with the most of that come first. Look there when you want to add a test.
- a folder for each area, with its `results.txt` and `shell.log`

`system/login/start.sh` and the Lua files in `system/hyprland/` aren't in these numbers. Their tests fail when a line of them
never ran.

What has to be checked by a person is in [checklist.md](checklist.md).

A few functions can never run there, such as one that needs a real keyboard.

`TEST_PCS=2` runs fewer areas at once, for a slow PC. `TEST_TIMEOUT=900` gives each area more seconds.

## Adding a test

```ts
area("clock", () => {
    test("shows the date when you click it", async () => {
        press(bar(), "Clock")
        await until(() => popupOpen("calendar").peek())
    })
})
```

- `area` has the name of its file. A new file in `tests/areas/` is found by itself.
- `tests/lib.ts` has the checks (`equal`, `has`, `ok`, `until`), the programs that were called (`called`), and what is on
  the screen (`button`, `press`, `textsIn`).
- `tests/screens.ts` uses every control of a window by itself (`crawl`), and has the mouse, keys and file windows.
- `tests/customize.ts` does that for the Customize window. New screens there are tested without any change.
- `withHyprland` lets Hyprland answer something else, such as where the mouse is. `changeDevice` does that for devices.
- An error in the log counts as a failure. `mayLog("text")` says that a test causes it on purpose. For errors while the shell
  starts, `area` has a list after the tests.
