# Vorleser

A read-aloud reader for PDF, EPUB and text files that runs entirely on the device.

- Open a book, tap a sentence, and it is read aloud with the current sentence highlighted.
- Page numbers, running headers and footers, and copyright boilerplate are skipped.
- PDFs can be shown as clean text or as the original page.
- Built-in German voices (Piper "Thorsten", medium and high quality) run on the device with no account, API or usage limit. You can also add your own Piper voice (`.onnx` + `.onnx.json`).
- Books, your place in them and downloaded voices are stored on the device. After the first visit the app opens without a connection.

## Hosting

The site is plain static files on the `gh-pages` branch. Turn on GitHub Pages for that branch (Settings, Pages, "Deploy from a branch", `gh-pages`, `/ (root)`).

## Credits

- Voices: [Piper](https://github.com/rhasspy/piper) "Thorsten" by Thorsten Müller (Thorsten-Voice dataset), packaged by the sherpa-onnx project.
- Speech runtime: ONNX Runtime Web. Phonemes: piper-phonemize / eSpeak NG (GPL-3.0).
- PDF.js, JSZip. Fonts: Literata, Figtree, Bricolage Grotesque (SIL Open Font License).
