# Brand jacket video

A light web app that puts the official Nuziveedu Seeds brand jacket (frame, seed packet, optional farmer details) on a video, entirely on the phone. The video is never uploaded anywhere for branding.

- Branding runs in the browser with WebCodecs (Mediabunny), faster than the video's length on most phones.
- Large 4K files (1 GB+) are read and written in small pieces, not loaded into memory.
- Output: H.264 MP4, 1080p or original size.
- Save to phone, share (WhatsApp etc.), or save to Google Drive in any Google account.
- Installs to the home screen and then appears in the Android Share menu.

## Adding languages and products

- Frames: add the PNG (transparent centre, 1080x1920 portrait or 1920x1080 landscape) next to index.html and an entry in `frames.json`.
- Seed packets: add the image next to index.html and an entry in `packets.json`.

## Google Drive

Put the OAuth Web client ID in `config.js` (`googleClientId`). Scope used: `drive.file` (the app only sees files it creates).
