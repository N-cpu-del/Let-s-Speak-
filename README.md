# Speaking Practice (Stage 2: recording and transcription)

Run: `npm install` then `npm run dev`. Check the build: `npm run build`.

## Deploy free on Cloudflare Pages
1. Put this folder in a GitHub repository.
2. In Cloudflare: Workers & Pages > Create > Pages > connect the repository.
3. Build command `npm run build`, output directory `dist`.
4. Open the https address on a phone. The microphone needs HTTPS (or localhost).

## Phone checklist (Android Chrome, iPhone Safari)
- Allow the microphone; also try refusing it
- Start, pause, resume, stop; play back and seek
- Discard, then DONE! CLEAR RECORDING
- Lock the screen or take a call mid-recording and see what survives
- One full 30-minute run: warning at 25:00, stop at 30:00

## Stage 2 tests (on an Android phone and an iPhone)
- Run the test recording with both models; copy each transcript and note the time shown
- Try 1, 5, 10 and 30 minute recordings on the oldest phone
- Press DONE! CLEAR RECORDING during transcription
The model comes from huggingface.co and the runtime from cdn.jsdelivr.net. No audio is sent to either.
test
