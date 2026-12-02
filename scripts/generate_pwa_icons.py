import os
from PIL import Image, ImageDraw

os.makedirs('frontend/public', exist_ok=True)

def create_icon(size):
    img = Image.new('RGBA', (size, size), color=(15, 23, 42, 255))
    draw = ImageDraw.Draw(img)
    
    pad = int(size * 0.12)
    draw.rounded_rectangle([pad, pad, size - pad, size - pad], radius=int(size * 0.15), fill=(37, 99, 235, 255))
    
    inner_pad = int(size * 0.25)
    sq_size = int(size * 0.14)
    
    # Top-left finder
    draw.rectangle([inner_pad, inner_pad, inner_pad + sq_size, inner_pad + sq_size], fill=(255, 255, 255, 255))
    draw.rectangle([inner_pad + sq_size//4, inner_pad + sq_size//4, inner_pad + 3*sq_size//4, inner_pad + 3*sq_size//4], fill=(37, 99, 235, 255))
    
    # Top-right finder
    draw.rectangle([size - inner_pad - sq_size, inner_pad, size - inner_pad, inner_pad + sq_size], fill=(255, 255, 255, 255))
    draw.rectangle([size - inner_pad - 3*sq_size//4, inner_pad + sq_size//4, size - inner_pad - sq_size//4, inner_pad + 3*sq_size//4], fill=(37, 99, 235, 255))
    
    # Bottom-left finder
    draw.rectangle([inner_pad, size - inner_pad - sq_size, inner_pad + sq_size, size - inner_pad], fill=(255, 255, 255, 255))
    draw.rectangle([inner_pad + sq_size//4, size - inner_pad - 3*sq_size//4, inner_pad + 3*sq_size//4, size - inner_pad - sq_size//4], fill=(37, 99, 235, 255))
    
    # Center & data marks
    mid = size // 2
    dot = int(size * 0.05)
    draw.rectangle([mid - dot, mid - dot, mid + dot, mid + dot], fill=(255, 255, 255, 255))
    draw.rectangle([mid + 2*dot, mid - dot, mid + 3*dot, mid + dot], fill=(255, 255, 255, 255))
    draw.rectangle([mid - 3*dot, mid + dot, mid - 2*dot, mid + 3*dot], fill=(255, 255, 255, 255))
    draw.rectangle([mid, mid + 2*dot, mid + 2*dot, mid + 3*dot], fill=(255, 255, 255, 255))
    
    return img

create_icon(192).save('frontend/public/pwa-192x192.png')
create_icon(512).save('frontend/public/pwa-512x512.png')
create_icon(180).save('frontend/public/apple-touch-icon.png')
create_icon(64).save('frontend/public/favicon.ico', format='ICO')

svg_content = """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <rect width="100" height="100" rx="20" fill="#2563eb"/>
  <rect x="20" y="20" width="25" height="25" fill="#ffffff"/>
  <rect x="25" y="25" width="15" height="15" fill="#2563eb"/>
  <rect x="55" y="20" width="25" height="25" fill="#ffffff"/>
  <rect x="60" y="25" width="15" height="15" fill="#2563eb"/>
  <rect x="20" y="55" width="25" height="25" fill="#ffffff"/>
  <rect x="25" y="60" width="15" height="15" fill="#2563eb"/>
  <rect x="55" y="55" width="10" height="10" fill="#ffffff"/>
  <rect x="70" y="70" width="10" height="10" fill="#ffffff"/>
</svg>"""

with open('frontend/public/masked-icon.svg', 'w') as f:
    f.write(svg_content)

print("Generated all PWA assets in frontend/public/")
