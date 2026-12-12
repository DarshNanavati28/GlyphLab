# ASCII Studio

Turn a photo into a page of characters, or watch a video play entirely in ASCII. Drop in a file and the preview starts as soon as your browser decodes it. Your media stays on your device.

**Open ASCII Studio** from this repository’s **Deployments → github-pages → View deployment**.

![ASCII Studio showing Saturn and its rings rendered in lilac characters, with the original image and video samples below](assets/studio-preview.png)

## Try it

Choose **Saturn** to explore the controls, or drop your own image or video onto the studio. Move **Resolution** to the left and watch the rings break into individual characters. Move it back to bring out finer details. Switch between **ASCII** and **Original** to compare the two views.

- **Shape the image.** Choose a character set, adjust contrast, or invert the tones. Under **Ink color**, choose the multicolor **Source colors** swatch to preserve the original colors in the preview, PNG, and video exports. Copy and plain text exports contain characters only.
- **Explore a clip.** Watch the ASCII preview play, pause on a frame, or scrub to a different moment.
- **Keep your artwork.** Copy the characters, save a plain text file, or export a PNG with your chosen colors. On supported browsers, you can also record the full clip as a silent ASCII video in real time.

## How it works

The studio draws each frame onto a small canvas, measures brightness across a grid, and assigns a character to each cell. Sparse characters represent shadows and denser characters fill the highlights. The grid accounts for the proportions of a monospace font so the subject keeps its shape.

Built with HTML, CSS, JavaScript, and the browser’s Canvas and MediaRecorder APIs. JPEG, PNG, and WebP are good image choices. MP4 and WebM playback depends on the video codec and browser. Animated GIFs produce a single ASCII frame.
