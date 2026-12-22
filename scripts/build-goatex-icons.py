import math
import os
import shutil
import struct
import zlib

SRC_LOGO = os.path.join("src", "assets", "goatex-logo.png")

os.makedirs("build", exist_ok=True)
os.makedirs("public", exist_ok=True)
os.makedirs(os.path.join("src", "assets"), exist_ok=True)

# Keep public/goatex-logo.png synced with the generated Discret V3.5 master PNG
shutil.copyfile(SRC_LOGO, os.path.join("public", "goatex-logo.png"))


def decode_png_rgba(path):
    data = open(path, "rb").read()
    assert data[:8] == b"\x89PNG\r\n\x1a\n", "Not a PNG"
    pos = 8
    width = height = bit_depth = color_type = 0
    idat = bytearray()
    while pos < len(data):
        length = struct.unpack(">I", data[pos : pos + 4])[0]
        tag = data[pos + 4 : pos + 8]
        chunk = data[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if tag == b"IHDR":
            width, height, bit_depth, color_type, _, _, _ = struct.unpack(">IIBBBBB", chunk)
        elif tag == b"IDAT":
            idat.extend(chunk)
        elif tag == b"IEND":
            break

    assert bit_depth == 8 and color_type in (2, 6), f"Unsupported PNG format: bd={bit_depth}, ct={color_type}"
    bpp = 4 if color_type == 6 else 3
    raw = zlib.decompress(bytes(idat))
    stride = width * bpp
    recon = bytearray(height * stride)

    def paeth(a, b, c):
        p = a + b - c
        pa, pb, pc = abs(p - a), abs(p - b), abs(p - c)
        if pa <= pb and pa <= pc:
            return a
        return b if pb <= pc else c

    i = 0
    for y in range(height):
        flt = raw[i]
        i += 1
        row_start = y * stride
        prev_start = (y - 1) * stride
        for x in range(stride):
            v = raw[i]
            i += 1
            a = recon[row_start + x - bpp] if x >= bpp else 0
            b = recon[prev_start + x] if y > 0 else 0
            c = recon[prev_start + x - bpp] if (x >= bpp and y > 0) else 0
            if flt == 0:
                val = v
            elif flt == 1:
                val = (v + a) & 0xFF
            elif flt == 2:
                val = (v + b) & 0xFF
            elif flt == 3:
                val = (v + ((a + b) >> 1)) & 0xFF
            elif flt == 4:
                val = (v + paeth(a, b, c)) & 0xFF
            else:
                raise ValueError(f"Unknown PNG filter {flt}")
            recon[row_start + x] = val

    if bpp == 4:
        return width, height, bytes(recon)

    rgba = bytearray(width * height * 4)
    for px in range(width * height):
        rgba[px * 4] = recon[px * 3]
        rgba[px * 4 + 1] = recon[px * 3 + 1]
        rgba[px * 4 + 2] = recon[px * 3 + 2]
        rgba[px * 4 + 3] = 255
    return width, height, bytes(rgba)


def encode_png(width, height, rgba_bytes):
    def chunk(tag, data):
        return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw.extend(rgba_bytes[y * stride : (y + 1) * stride])
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )


def write_ico(path, png_images):
    header = struct.pack("<HHH", 0, 1, len(png_images))
    entries = bytearray()
    offset = 6 + 16 * len(png_images)
    blobs = bytearray()
    for size, data in png_images:
        w = 0 if size >= 256 else size
        h = 0 if size >= 256 else size
        entries.extend(struct.pack("<BBBBHHII", w, h, 0, 0, 1, 32, len(data), offset))
        blobs.extend(data)
        offset += len(data)
    with open(path, "wb") as f:
        f.write(header + bytes(entries) + bytes(blobs))


def sd_rounded_box(px, py, bx, by, r):
    qx = abs(px) - bx + r
    qy = abs(py) - by + r
    return math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - r


src_w, src_h, src_rgba = decode_png_rgba(SRC_LOGO)


def sample_area(x0, y0, x1, y1):
    ix0 = max(0, int(math.floor(x0)))
    iy0 = max(0, int(math.floor(y0)))
    ix1 = min(src_w, int(math.ceil(x1)))
    iy1 = min(src_h, int(math.ceil(y1)))
    if ix1 <= ix0 or iy1 <= iy0:
        return (0.0, 0.0, 0.0, 0.0)
    r_acc = g_acc = b_acc = a_acc = w_acc = 0.0
    for sy in range(iy0, iy1):
        wy = min(sy + 1.0, y1) - max(float(sy), y0)
        row = sy * src_w
        for sx in range(ix0, ix1):
            wx = min(sx + 1.0, x1) - max(float(sx), x0)
            wt = wx * wy
            idx = (row + sx) * 4
            a = src_rgba[idx + 3] / 255.0
            r_acc += src_rgba[idx] * a * wt
            g_acc += src_rgba[idx + 1] * a * wt
            b_acc += src_rgba[idx + 2] * a * wt
            a_acc += a * wt
            w_acc += wt
    if w_acc <= 0.0:
        return (0.0, 0.0, 0.0, 0.0)
    a_out = a_acc / w_acc
    if a_acc <= 1e-6:
        return (0.0, 0.0, 0.0, 0.0)
    return (r_acc / a_acc, g_acc / a_acc, b_acc / a_acc, a_out)


def render_white_squircle_icon(size):
    out = bytearray(size * size * 4)
    # Optical margin: logo occupies 80% of width inside a crisp pure-white squircle
    pad_ratio = 0.80
    scale = (size * pad_ratio) / max(src_w, src_h)
    draw_w = src_w * scale
    draw_h = src_h * scale
    off_x = (size - draw_w) * 0.5
    off_y = (size - draw_h) * 0.5
    aa = 2.0 / size

    for y in range(size):
        ny = ((y + 0.5) / size) * 2.0 - 1.0
        for x in range(size):
            nx = ((x + 0.5) / size) * 2.0 - 1.0
            d = sd_rounded_box(nx, ny, 0.92, 0.92, 0.34)
            mask = max(0.0, min(1.0, 0.5 - d / aa))
            if mask <= 0.0:
                continue

            # Pure uniform white background (#FFFFFF) with subtle hairline edge separation
            bg_r = bg_g = bg_b = 255.0
            d_edge = abs(d + 0.014) - 0.012
            edge_a = max(0.0, min(1.0, 0.5 - d_edge / aa))
            if edge_a > 0.0:
                bg_r = 255.0 * (1 - edge_a * 0.12) + 210.0 * (edge_a * 0.12)
                bg_g = 255.0 * (1 - edge_a * 0.12) + 218.0 * (edge_a * 0.12)
                bg_b = 255.0 * (1 - edge_a * 0.12) + 230.0 * (edge_a * 0.12)

            # Composite exact GOATEX logo preserving original proportions
            lx0 = (x - off_x) / scale
            ly0 = (y - off_y) / scale
            lx1 = (x + 1.0 - off_x) / scale
            ly1 = (y + 1.0 - off_y) / scale

            if lx1 > 0 and ly1 > 0 and lx0 < src_w and ly0 < src_h:
                lr, lg, lb, la = sample_area(lx0, ly0, lx1, ly1)
                r = bg_r * (1.0 - la) + lr * la
                g = bg_g * (1.0 - la) + lg * la
                b = bg_b * (1.0 - la) + lb * la
            else:
                r, g, b = bg_r, bg_g, bg_b

            idx = (y * size + x) * 4
            out[idx] = int(max(0, min(255, round(r))))
            out[idx + 1] = int(max(0, min(255, round(g))))
            out[idx + 2] = int(max(0, min(255, round(b))))
            out[idx + 3] = int(max(0, min(255, round(mask * 255.0))))

    return bytes(out)


def encode_ico_dib(size, rgba_bytes):
    """Encode uncompressed 32bpp BGRA DIB + 1bpp AND mask per Win32 ICO spec."""
    and_stride = ((size + 31) // 32) * 4
    xor_size = size * size * 4
    and_size = and_stride * size
    header = struct.pack(
        "<IiiHHIIiiII",
        40,              # biSize
        size,            # biWidth
        size * 2,        # biHeight (XOR + AND)
        1,               # biPlanes
        32,              # biBitCount
        0,               # biCompression = BI_RGB
        xor_size + and_size,
        0, 0, 0, 0,
    )
    xor_buf = bytearray(xor_size)
    and_buf = bytearray(and_size)
    for y in range(size):
        src_y = size - 1 - y
        src_row = src_y * size * 4
        dst_row = y * size * 4
        and_row = y * and_stride
        for x in range(size):
            si = src_row + x * 4
            di = dst_row + x * 4
            r, g, b, a = rgba_bytes[si], rgba_bytes[si + 1], rgba_bytes[si + 2], rgba_bytes[si + 3]
            xor_buf[di] = b
            xor_buf[di + 1] = g
            xor_buf[di + 2] = r
            xor_buf[di + 3] = a
            if a == 0:
                and_buf[and_row + (x >> 3)] |= 0x80 >> (x & 7)
    return header + bytes(xor_buf) + bytes(and_buf)


sizes = [16, 32, 48, 64, 128, 256]
ico_images = []
for s in sizes:
    rgba = render_white_squircle_icon(s)
    if s == 256:
        p = encode_png(s, s, rgba)
        open("build/icon.png", "wb").write(p)
        open("public/icon.png", "wb").write(p)
        ico_images.append((s, p))
    else:
        ico_images.append((s, encode_ico_dib(s, rgba)))

write_ico("build/icon.ico", ico_images)
print(f"GOATEX official icons generated from {src_w}x{src_h} master PNG.")
