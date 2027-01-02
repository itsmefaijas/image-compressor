# Image Compressor

Shrink photos for WhatsApp, websites and email right in your browser. Resize, pick a format and quality (or a target size), compare before and after, and download one photo or a ZIP of all. Photos never leave your device.

**Live demo:** https://itsmefaijas.github.io/image-compressor/

## Features

- Drag and drop or choose many photos at once
- JPEG, WebP or lossless PNG; "auto" keeps transparency by switching transparent PNGs to WebP
- Quality slider, or a target size in KB (finds the best quality by binary search)
- Maximum width and height, never enlarging small photos
- Before/after slider and per-photo savings
- Download each photo or everything as a ZIP (built-in ZIP writer)
- Re-encoding through a canvas drops EXIF data such as GPS location, and the page shows what each original carried (place, camera, date) so you know what was removed
- One-tap presets: WhatsApp, website, email, Instagram, government form (under 100 KB), thumbnail
- File name patterns such as `{name}-{w}x{h}` or `shop-{n}`
- Keeps the original when it is already smaller than the result
- Paste a screenshot with Ctrl+V

## Run locally

Open `index.html`. Tests: `node --test`.

## License

MIT © Faijas · AutoTechServe
