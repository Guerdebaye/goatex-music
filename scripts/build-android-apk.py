import math
import os
import shutil
import struct
import subprocess
import sys
import zipfile
import zlib

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
ANDROID_DIR = os.path.join(ROOT, "android")
DIST_DIR = os.path.join(ROOT, "dist")
BUILD_OUT = os.path.join(ANDROID_DIR, "build")
RELEASE_DIR = os.path.join(ROOT, "release")
KEYSTORE_PATH = os.path.join(ROOT, "build", "goatex-android.keystore")
SRC_LOGO = os.path.join(ROOT, "src", "assets", "goatex-logo.png")

JDK_BIN = r"C:\Users\PC\.jdks\openjdk-25.0.1\bin"
SDK_DIR = os.path.join(os.environ.get("LOCALAPPDATA", ""), "Android", "Sdk")
BUILD_TOOLS = os.path.join(SDK_DIR, "build-tools", "36.1.0")
if not os.path.exists(BUILD_TOOLS):
    BUILD_TOOLS = os.path.join(SDK_DIR, "build-tools", "35.0.0")
ANDROID_JAR = os.path.join(SDK_DIR, "platforms", "android-36", "android.jar")

AAPT2 = os.path.join(BUILD_TOOLS, "aapt2.exe")
D8 = os.path.join(BUILD_TOOLS, "d8.bat")
ZIPALIGN = os.path.join(BUILD_TOOLS, "zipalign.exe")
APKSIGNER = os.path.join(BUILD_TOOLS, "apksigner.bat")
JAVAC = os.path.join(JDK_BIN, "javac.exe")
KEYTOOL = os.path.join(JDK_BIN, "keytool.exe")


def run(cmd, env=None):
    print(">>", " ".join(cmd))
    res = subprocess.run(cmd, env=env, capture_output=True, text=True)
    if res.stdout:
        print(res.stdout.strip())
    if res.stderr:
        print(res.stderr.strip(), file=sys.stderr)
    if res.returncode != 0:
        raise RuntimeError(f"Command failed ({res.returncode}): {' '.join(cmd)}")
    return res


def decode_png_rgba(path):
    data = open(path, "rb").read()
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
            else:
                val = (v + paeth(a, b, c)) & 0xFF
            recon[row_start + x] = val
    if bpp == 4:
        return width, height, bytes(recon)
    rgba = bytearray(width * height * 4)
    for px in range(width * height):
        rgba[px * 4 : px * 4 + 3] = recon[px * 3 : px * 3 + 3]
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
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")


def sd_rounded_box(px, py, bx, by, r):
    qx = abs(px) - bx + r
    qy = abs(py) - by + r
    return math.hypot(max(qx, 0.0), max(qy, 0.0)) + min(max(qx, qy), 0.0) - r


def generate_android_icons():
    src_w, src_h, src_rgba = decode_png_rgba(SRC_LOGO)

    def sample(x0, y0, x1, y1):
        ix0 = max(0, int(math.floor(x0)))
        iy0 = max(0, int(math.floor(y0)))
        ix1 = min(src_w, int(math.ceil(x1)))
        iy1 = min(src_h, int(math.ceil(y1)))
        if ix1 <= ix0 or iy1 <= iy0:
            return (0.0, 0.0, 0.0, 0.0)
        ra = ga = ba = aa = wa = 0.0
        for sy in range(iy0, iy1):
            wy = min(sy + 1.0, y1) - max(float(sy), y0)
            row = sy * src_w
            for sx in range(ix0, ix1):
                wx = min(sx + 1.0, x1) - max(float(sx), x0)
                wt = wx * wy
                idx = (row + sx) * 4
                a = src_rgba[idx + 3] / 255.0
                ra += src_rgba[idx] * a * wt
                ga += src_rgba[idx + 1] * a * wt
                ba += src_rgba[idx + 2] * a * wt
                aa += a * wt
                wa += wt
        if aa <= 1e-6 or wa <= 0.0:
            return (0.0, 0.0, 0.0, 0.0)
        return (ra / aa, ga / aa, ba / aa, aa / wa)

    def render_icon(size, circle=False):
        out = bytearray(size * size * 4)
        scale = (size * 0.72) / max(src_w, src_h)
        off_x = (size - src_w * scale) * 0.5
        off_y = (size - src_h * scale) * 0.5
        aa = 2.0 / size
        for y in range(size):
            ny = ((y + 0.5) / size) * 2.0 - 1.0
            for x in range(size):
                nx = ((x + 0.5) / size) * 2.0 - 1.0
                d = (math.hypot(nx, ny) - 0.94) if circle else sd_rounded_box(nx, ny, 0.92, 0.92, 0.34)
                mask = max(0.0, min(1.0, 0.5 - d / aa))
                if mask <= 0.0:
                    continue
                r = g = b = 255.0
                lx0 = (x - off_x) / scale
                ly0 = (y - off_y) / scale
                lx1 = (x + 1.0 - off_x) / scale
                ly1 = (y + 1.0 - off_y) / scale
                if lx1 > 0 and ly1 > 0 and lx0 < src_w and ly0 < src_h:
                    lr, lg, lb, la = sample(lx0, ly0, lx1, ly1)
                    r = 255.0 * (1.0 - la) + lr * la
                    g = 255.0 * (1.0 - la) + lg * la
                    b = 255.0 * (1.0 - la) + lb * la
                idx = (y * size + x) * 4
                out[idx] = int(max(0, min(255, round(r))))
                out[idx + 1] = int(max(0, min(255, round(g))))
                out[idx + 2] = int(max(0, min(255, round(b))))
                out[idx + 3] = int(max(0, min(255, round(mask * 255.0))))
        return encode_png(size, size, bytes(out))

    densities = [
        ("mipmap-mdpi", 48),
        ("mipmap-hdpi", 72),
        ("mipmap-xhdpi", 96),
        ("mipmap-xxhdpi", 144),
        ("mipmap-xxxhdpi", 192),
    ]
    for folder, px in densities:
        dpath = os.path.join(ANDROID_DIR, "res", folder)
        os.makedirs(dpath, exist_ok=True)
        open(os.path.join(dpath, "ic_launcher.png"), "wb").write(render_icon(px, circle=False))
        open(os.path.join(dpath, "ic_launcher_round.png"), "wb").write(render_icon(px, circle=True))
    print("Generated official white-backed GOATEX Android launcher icons (mdpi..xxxhdpi).")


def main():
    env = os.environ.copy()
    env["JAVA_HOME"] = os.path.dirname(JDK_BIN)
    env["PATH"] = JDK_BIN + os.pathsep + BUILD_TOOLS + os.pathsep + env.get("PATH", "")

    if not os.path.exists(os.path.join(DIST_DIR, "index.html")):
        raise RuntimeError("Vite dist/index.html missing — run npm run build:renderer first.")

    # 1. Generate official Android mipmap icons
    generate_android_icons()

    # 2. Clean build folder and sync Vite dist -> android/assets/www
    if os.path.exists(BUILD_OUT):
        shutil.rmtree(BUILD_OUT)
    os.makedirs(BUILD_OUT, exist_ok=True)
    os.makedirs(RELEASE_DIR, exist_ok=True)

    assets_root = os.path.join(BUILD_OUT, "assets")
    www_dir = os.path.join(assets_root, "www")
    shutil.copytree(DIST_DIR, www_dir)

    # 3. Compile Android resources with aapt2
    res_zip = os.path.join(BUILD_OUT, "compiled_res.zip")
    run([AAPT2, "compile", "--dir", os.path.join(ANDROID_DIR, "res"), "-o", res_zip], env=env)

    # 4. Link base APK (with manifest, resources, icons, and Vite web assets!)
    gen_java = os.path.join(BUILD_OUT, "gen")
    os.makedirs(gen_java, exist_ok=True)
    base_apk = os.path.join(BUILD_OUT, "base.apk")
    run(
        [
            AAPT2,
            "link",
            "-o",
            base_apk,
            "-I",
            ANDROID_JAR,
            "--manifest",
            os.path.join(ANDROID_DIR, "AndroidManifest.xml"),
            "-A",
            assets_root,
            "--java",
            gen_java,
            "--min-sdk-version",
            "26",
            "--target-sdk-version",
            "35",
            "--version-code",
            "200",
            "--version-name",
            "2.0.0",
            res_zip,
        ],
        env=env,
    )

    # 5. Compile Java sources targeting Java 17 bytecode for Android d8
    classes_dir = os.path.join(BUILD_OUT, "classes")
    os.makedirs(classes_dir, exist_ok=True)
    java_sources = [os.path.join(ANDROID_DIR, "src", "com", "goatex", "music", "MainActivity.java")]
    r_java = os.path.join(gen_java, "com", "goatex", "music", "R.java")
    if os.path.exists(r_java):
        java_sources.append(r_java)

    run(
        [
            JAVAC,
            "--release",
            "17",
            "-encoding",
            "UTF-8",
            "-classpath",
            ANDROID_JAR,
            "-d",
            classes_dir,
            *java_sources,
        ],
        env=env,
    )

    # 6. Dex all .class files with d8
    class_files = []
    for root_d, _, files in os.walk(classes_dir):
        for fn in files:
            if fn.endswith(".class"):
                class_files.append(os.path.join(root_d, fn))
    dex_dir = os.path.join(BUILD_OUT, "dex")
    os.makedirs(dex_dir, exist_ok=True)
    run(
        [
            "cmd",
            "/c",
            D8,
            "--release",
            "--min-api",
            "26",
            "--lib",
            ANDROID_JAR,
            "--output",
            dex_dir,
            *class_files,
        ],
        env=env,
    )

    # 7. Pack classes.dex into APK
    dex_path = os.path.join(dex_dir, "classes.dex")
    unaligned_apk = os.path.join(BUILD_OUT, "unaligned.apk")
    shutil.copyfile(base_apk, unaligned_apk)
    with zipfile.ZipFile(unaligned_apk, "a", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.write(dex_path, "classes.dex")

    # 8. Zipalign for Android 11+ compatibility
    aligned_apk = os.path.join(BUILD_OUT, "aligned.apk")
    run([ZIPALIGN, "-f", "-p", "4", unaligned_apk, aligned_apk], env=env)

    # 9. Create persistent signing keystore if needed
    if not os.path.exists(KEYSTORE_PATH):
        os.makedirs(os.path.dirname(KEYSTORE_PATH), exist_ok=True)
        run(
            [
                KEYTOOL,
                "-genkeypair",
                "-v",
                "-keystore",
                KEYSTORE_PATH,
                "-alias",
                "goatex-music",
                "-keyalg",
                "RSA",
                "-keysize",
                "2048",
                "-validity",
                "10000",
                "-storepass",
                "goatex2026music",
                "-keypass",
                "goatex2026music",
                "-dname",
                "CN=GOATEX MUSIC, O=Hyacinthe Guerdebaye Mouledjim, C=TD",
            ],
            env=env,
        )

    # 10. Sign APK with v1 + v2 + v3 schemes (required for Xender install on Android 8..16)
    final_apk = os.path.join(RELEASE_DIR, "GOATEX-Music-v2.0.apk")
    run(
        [
            "cmd",
            "/c",
            APKSIGNER,
            "sign",
            "--ks",
            KEYSTORE_PATH,
            "--ks-key-alias",
            "goatex-music",
            "--ks-pass",
            "pass:goatex2026music",
            "--key-pass",
            "pass:goatex2026music",
            "--v1-signing-enabled",
            "true",
            "--v2-signing-enabled",
            "true",
            "--v3-signing-enabled",
            "true",
            "--out",
            final_apk,
            aligned_apk,
        ],
        env=env,
    )

    # 11. Cryptographic signature verification
    run(["cmd", "/c", APKSIGNER, "verify", "--verbose", final_apk], env=env)
    size_mb = os.path.getsize(final_apk) / (1024 * 1024)
    print(f"SUCCESS: Built & verified {final_apk} ({size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
