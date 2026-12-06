import zlib
import struct
import math
import os

def create_png(width, height, get_pixel):
    """
    Creates a valid RGBA PNG file.
    get_pixel(x, y) returns (r, g, b, a) tuples with 0-255 values.
    """
    raw_data = bytearray()
    for y in range(height):
        raw_data.append(0)  # Filter type: 0 (None)
        for x in range(width):
            r, g, b, a = get_pixel(x, y)
            raw_data.extend([
                max(0, min(255, int(r))),
                max(0, min(255, int(g))),
                max(0, min(255, int(b))),
                max(0, min(255, int(a)))
            ])
    
    compressed = zlib.compress(raw_data, 9)
    
    def chunk(chunk_type, data):
        c = chunk_type + data
        crc = zlib.crc32(c) & 0xffffffff
        return struct.pack('>I', len(data)) + c + struct.pack('>I', crc)
    
    # 8-byte PNG signature
    png = bytearray(b'\x89PNG\r\n\x1a\n')
    
    # IHDR chunk: width, height, bit_depth=8, color_type=6 (RGBA), compression=0, filter=0, interlace=0
    ihdr_data = struct.pack('>IIBBBBB', width, height, 8, 6, 0, 0, 0)
    png.extend(chunk(b'IHDR', ihdr_data))
    
    # IDAT chunk
    png.extend(chunk(b'IDAT', compressed))
    
    # IEND chunk
    png.extend(chunk(b'IEND', b''))
    
    return bytes(png)

def generate_icons():
    os.makedirs('public', exist_ok=True)
    
    def render_icon(size, is_maskable=False):
        center_x = size / 2.0
        center_y = size / 2.0
        radius = size * 0.46
        corner_r = size * 0.22
        
        def get_pixel(x, y):
            # Check corner rounding if not maskable
            if not is_maskable:
                # Rounded rect distance test
                dx = max(abs(x - center_x) - (size / 2 - corner_r), 0)
                dy = max(abs(y - center_y) - (size / 2 - corner_r), 0)
                if dx * dx + dy * dy > corner_r * corner_r:
                    return (0, 0, 0, 0) # transparent outside rounded border
            
            # Gradient background (Navy to dark slate)
            t = y / size
            bg_r = int(30 * (1 - t) + 15 * t)
            bg_g = int(58 * (1 - t) + 23 * t)
            bg_b = int(138 * (1 - t) + 42 * t)
            
            # Subtle inner border for non-maskable
            if not is_maskable:
                if (x <= 4 or x >= size - 5 or y <= 4 or y >= size - 5):
                    return (min(255, bg_r + 40), min(255, bg_g + 50), min(255, bg_b + 80), 255)

            # Normalized coordinates (-1 to 1) relative to center
            scale = 0.75 if is_maskable else 0.88
            nx = (x - center_x) / (size * 0.5 * scale)
            ny = (y - (center_y - size * 0.02)) / (size * 0.5 * scale)
            
            # Academic Cap Diamond: |nx| / 0.85 + |ny + 0.15| / 0.38 <= 1.0 (approx diamond)
            # Diamond center at (0, -0.15)
            dy_cap = ny - (-0.15)
            diamond_val = abs(nx) / 0.82 + abs(dy_cap) / 0.36
            if diamond_val <= 1.0:
                # Cap top surface - white/slate highlight
                c_light = int(245 - 25 * (nx * 0.5 + ny * 0.5))
                return (c_light, c_light, min(255, c_light + 10), 255)
            
            # Cap Skull Cap (underneath diamond):
            if abs(nx) <= 0.42 and 0.0 <= ny <= 0.42:
                # Parabolic curve for skull cap
                bottom_limit = 0.42 - 0.5 * (nx * nx)
                if ny <= bottom_limit:
                    return (220, 226, 235, 255)
            
            # Gold Tassel String & Button:
            # Button at center (0, -0.15)
            dist_center = math.sqrt(nx * nx + (ny - (-0.15)) ** 2)
            if dist_center <= 0.06:
                return (245, 158, 11, 255) # Amber 500
                
            # Tassel string hanging down right side
            # From (0.1, -0.1) curving to (0.65, 0.35)
            if 0.0 <= nx <= 0.72 and -0.1 <= ny <= 0.42:
                expected_y = 0.5 * nx * nx + 0.2 * nx - 0.08
                if abs(ny - expected_y) < 0.035:
                    return (251, 191, 36, 255) # Gold
            # Tassel pendant at end (0.64, 0.34)
            dist_pendant = math.sqrt((nx - 0.62) ** 2 + (ny - 0.32) ** 2)
            if dist_pendant <= 0.075:
                return (217, 119, 6, 255)
                
            # Open Book / Diploma beneath cap:
            # Between ny 0.48 and 0.74, nx between -0.65 and 0.65
            if 0.46 <= ny <= 0.74 and abs(nx) <= 0.68:
                spine = abs(nx)
                book_curve = 0.56 + 0.12 * math.cos(nx * 3.8)
                if abs(ny - book_curve) <= 0.09 and spine >= 0.03:
                    # Gold page ribbon
                    return (251, 191, 36, 255)
            
            # Golden Crest Star at top (0, -0.65)
            dist_star = math.sqrt(nx * nx + (ny - (-0.62)) ** 2)
            if dist_star <= 0.06:
                return (251, 191, 36, 255)
                
            return (bg_r, bg_g, bg_b, 255)
            
        return create_png(size, size, get_pixel)

    print("Generating pwa-192x192.png...")
    with open('public/pwa-192x192.png', 'wb') as f:
        f.write(render_icon(192, is_maskable=False))
        
    print("Generating pwa-512x512.png...")
    with open('public/pwa-512x512.png', 'wb') as f:
        f.write(render_icon(512, is_maskable=False))

    print("Generating pwa-maskable-512x512.png...")
    with open('public/pwa-maskable-512x512.png', 'wb') as f:
        f.write(render_icon(512, is_maskable=True))
        
    print("Generating apple-touch-icon.png...")
    with open('public/apple-touch-icon.png', 'wb') as f:
        f.write(render_icon(180, is_maskable=False))

    print("Generating favicon.ico...")
    with open('public/favicon.ico', 'wb') as f:
        f.write(render_icon(48, is_maskable=False))

    print("All PWA icons successfully generated!")

if __name__ == '__main__':
    generate_icons()
