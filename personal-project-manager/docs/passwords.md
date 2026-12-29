# Passwords: how it is protected

Sundial is open source, so this page says exactly what it does. The code is in `src/lib/vault/`.

## What is stored

| Where | What someone who copies it sees |
|---|---|
| Database (`keyring`, `logins`), backups, snapshots, Sync Folder, Undo | Ciphertext, random ids, how many logins there are, and when each was last changed |
| Handover files, CSV exports, search (⌘K), the address bar | Nothing about logins |

Names, sites, user names, passwords, notes and earlier passwords are all encrypted. Lengths are rounded up to 256 bytes.

## How

- Each vault has a random 256-bit **data key**. Every login is sealed with it using AES-256-GCM and a fresh random nonce. The vault, table, record and field are bound in, so sealed text cannot be moved to another record.
- The **master password** is stretched with Argon2id (64 MiB, 3 passes, random salt; [`@noble/hashes`](https://github.com/paulmillr/noble-hashes)) and locks the data key. It must be 12 characters or more and take at least 10^14 guesses by [zxcvbn's](https://github.com/zxcvbn-ts/zxcvbn) estimate. It is never stored.
- The **recovery key** (140 random bits) locks a second copy of the data key. It stays on screen until you say you have saved it. Until then it is kept encrypted with the data key, so it is still there after you visit another page, after a lock (unlock first) and after a restart. Then that copy is deleted, and the key cannot be shown again; you can make a new one.
- While open, the data key is in memory as a key that page code can use but not read. It is dropped on lock, on reload, after the idle time, and after the computer slept.
- **Copied passwords** are cleared after 30 seconds. The Mac and Windows apps also mark them so clipboard histories and cloud clipboards skip them, and clear them only if they are still there. A web page cannot see whether you copied something else in another window, so there it asks first.
- The page may contact only its own address, GitHub (to look for updates) and Google Fonts. It will not open the vault inside another site's page.
- The generator uses the browser's cryptographic random numbers without bias. Four words from the EFF's list (7,773 of its 7,776) and a digit give about 2^57 possibilities; twenty random characters about 2^122.

## Restoring, merging, deleting

- A restore or a merge never deletes a login. The newer version of each one stays. Start fresh keeps them. *Delete all data* and *Delete all saved logins* remove them.
- Two vaults from two devices sit side by side. Neither replaces the other.

## What it cannot do

- **Protect an unlocked computer that has malware on it.** Whatever can read your screen, keyboard or the app's memory can read an open vault. This is true of every password manager.
- **Take back old copies.** Changing the master password does not change backups made before: they open with the old one. If someone may know your old master password and have an old backup, change the passwords saved in it.
- **Guard the web version as well as the app.** Browser extensions can read the pages you open, and the web version is served from the same address as the author's other pages. Prefer the Mac or Windows app for logins.
- **Fill in forms.** Sundial has no browser extension: copy and paste.
- **Know about breaches.** It finds weak and reused passwords on your device, and asks no online service.

It has been tested (`tests/vault.test.mjs`, and the `passwords` part of `tests/e2e-interactivity.test.mjs`), but no outside expert has audited it.
