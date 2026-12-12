# ASCII Studio

Drop an image or video into ASCII Studio to see it redrawn with text characters. Images appear as soon as they load. Videos play frame by frame in ASCII. Conversion runs in the browser, so your media stays on your device.

## Open the studio

Download and extract the project, then open `index.html` in a modern browser. Keep the JavaScript files, stylesheet, and `assets/` folder alongside it. You can also try one of the built-in samples before choosing your own file.

## Convert a file

1. Drag a file onto the page or select **Upload media**. Conversion starts automatically.
2. Adjust **Resolution** to set the number of characters across each row. More columns reveal finer details. Change the character set, contrast, or ink color to refine the result.
3. Switch between **ASCII** and **Original** to compare them. For videos, pause or scrub to pick a particular frame.

## Save the result

| Action | Result |
| --- | --- |
| Copy | Copies the current frame as text. Paste it into a monospace editor to preserve alignment. |
| Export → Plain text | Downloads the current frame as a `.txt` file. |
| Export → PNG image | Saves the current frame with its selected ink color and background. |
| Export → ASCII video | Records the full clip as a silent ASCII video. The browser chooses the supported output format, usually WebM. |

Video export records in real time. Keep the tab active until the download starts. The video export option appears when a video is loaded and the browser supports recording.

## Supported media

JPEG, PNG, and WebP are good choices for images. Animated GIFs produce a still ASCII frame. For animation, use a video such as MP4 or WebM. Playback depends on the browser's support for the codec inside the file. If a file fails to open, try saving it as PNG or JPEG for an image, or re-encoding it with a browser-supported video codec.

## Publish on GitHub Pages

1. Commit `index.html`, `studio.css`, `studio.js`, `ascii-engine.js`, and the complete `assets/` folder to the root of your publishing branch.
2. Open the repository's **Settings → Pages**. Under **Build and deployment**, choose **Deploy from a branch**.
3. Choose your branch and the **/(root)** folder, then save. Once deployment finishes, open the site URL shown on the Pages settings screen.

The project uses relative asset paths, so it can run under a repository URL such as `https://USERNAME.github.io/REPOSITORY/`. [GitHub Pages publishing instructions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site)
