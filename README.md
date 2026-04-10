# Lithograph Generator

Turn any image into a 3D lithograph-style model. Upload an image, and the app converts pixel colors into height — colors that differ most from the image's average are raised higher, creating a textured relief surface. Works especially well with high-contrast or black & white images.

## Features

- **Image upload & cropping** — crop to a region of interest or use the full image
- **Color-to-height mapping** — pixel height is based on color distance from the image average, so identical colors always produce the same height
- **Live 3D preview** — orbit, zoom, and pan the model before exporting
- **Adjustable settings:**
  - Height scale
  - Mesh resolution (32–512)
  - Smoothing passes
  - Invert heights
  - Toggle original image as texture
  - Base thickness for a solid bottom
- **Export** — download as STL or OBJ for 3D printing or other software
- **Stats overlay** — see vertex/triangle counts and grid dimensions before exporting

## Getting Started

### Prerequisites

- [Node.js](https://nodejs.org/) (v18+)
- [pnpm](https://pnpm.io/) (or npm/yarn)

### Install & Run

```bash
# Install dependencies
pnpm install

# Start dev server
pnpm dev

# Build for production
pnpm build

# Preview production build
pnpm preview
```

## How It Works

1. **Upload** an image (PNG, JPG, etc.)
2. **Crop** the image or use it as-is
3. The app computes the **average color** of the image, then calculates each pixel's **color distance** from that average
4. Pixels with the same color always get the **same height** — more distinct colors rise higher
5. The result is rendered as a 3D mesh with **Three.js**
6. Tweak settings and **export** when you're happy with the result

## Tech Stack

- [Vite](https://vitejs.dev/) — build tool
- [Three.js](https://threejs.org/) — 3D rendering
- [Cropper.js](https://fengyuanchen.github.io/cropperjs/) — image cropping

## License

MIT