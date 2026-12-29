import json
import math
import os
import shutil
import struct
import subprocess
import sys
import zipfile
import zlib

IS_WIN = os.name == "nt"
ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
ANDROID_DIR = os.path.join(ROOT, "android")
DIST_DIR = os.path.join(ROOT, "dist")
BUILD_OUT = os.path.join(ANDROID_DIR, "build")
RELEASE_DIR = os.path.join(ROOT, "release")
KEYSTORE_PATH = os.path.join(ROOT, "build", "goatex-android.keystore")
SRC_LOGO = os.path.join(ROOT, "src", "assets", "goatex-logo.png")


def detect_sdk_dir():
    candidates = [
        os.environ.get("ANDROID_HOME"),
        os.environ.get("ANDROID_SDK_ROOT"),
        os.path.join(os.environ.get("LOCALAPPDATA", ""), "Android", "Sdk") if IS_WIN else None,
        os.path.expanduser("~/Android/Sdk"),
        "/usr/local/lib/android/sdk",
    ]
    for c in candidates:
        if c and os.path.isdir(c):
            return c
    raise RuntimeError("Android SDK not found (set ANDROID_HOME or install Android SDK).")


def pick_latest_subdir(parent, prefix=""):
    if not os.path.isdir(parent):
        return None
    entries = [d for d in os.listdir(parent) if d.startswith(prefix) and os.path.isdir(os.path.join(parent, d))]
    if not entries:
        return None

    def ver_key(name):
        parts = name[len(prefix) :].replace("-", ".").split(".")
        return tuple(int(p) if p.isdigit() else 0 for p in parts)

    entries.sort(key=ver_key, reverse=True)
    return os.path.join(parent, entries[0])


def detect_jdk_bin():
    candidates = [
        os.path.join(os.environ.get("JAVA_HOME", ""), "bin") if os.environ.get("JAVA_HOME") else None,
        r"C:\Users\PC\.jdks\openjdk-25.0.1\bin" if IS_WIN else None,
    ]
    javac_name = "javac.exe" if IS_WIN else "javac"
    for c in candidates:
        if c and os.path.isfile(os.path.join(c, javac_name)):
            return c
    which_javac = shutil.which(javac_name)
    if which_javac:
        return os.path.dirname(which_javac)
    raise RuntimeError("JDK javac not found (set JAVA_HOME).")


SDK_DIR = detect_sdk_dir()
JDK_BIN = detect_jdk_bin()
BUILD_TOOLS = pick_latest_subdir(os.path.join(SDK_DIR, "build-tools"))
PLATFORM_DIR = pick_latest_subdir(os.path.join(SDK_DIR, "platforms"), prefix="android-")
if not BUILD_TOOLS or not PLATFORM_DIR:
    raise RuntimeError(f"Android build-tools or platforms missing under {SDK_DIR}")
ANDROID_JAR = os.path.join(PLATFORM_DIR, "android.jar")

AAPT2 = os.path.join(BUILD_TOOLS, "aapt2.exe" if IS_WIN else "aapt2")
D8 = os.path.join(BUILD_TOOLS, "d8.bat" if IS_WIN else "d8")
ZIPALIGN = os.path.join(BUILD_TOOLS, "zipalign.exe" if IS_WIN else "zipalign")
APKSIGNER = os.path.join(BUILD_TOOLS, "apksigner.bat" if IS_WIN else "apksigner")
JAVAC = os.path.join(JDK_BIN, "javac.exe" if IS_WIN else "javac")
KEYTOOL = os.path.join(JDK_BIN, "keytool.exe" if IS_WIN else "keytool")
KEYSTORE_PASS = os.environ.get("GOATEX_KEYSTORE_PASS") or "goatex2026music"


def wrap_script_cmd(tool_path, args):
    if IS_WIN and tool_path.lower().endswith(".bat"):
        return ["cmd", "/c", tool_path, *args]
    return [tool_path, *args]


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

    def find_bbox():
        min_x, min_y, max_x, max_y = src_w, src_h, -1, -1
        for y in range(src_h):
            row = y * src_w * 4
            for x in range(src_w):
                if src_rgba[row + x * 4 + 3] > 2:
                    if x < min_x: min_x = x
                    if y < min_y: min_y = y
                    if x > max_x: max_x = x
                    if y > max_y: max_y = y
        if max_x < min_x or max_y < min_y:
            return (0.0, 0.0, float(src_w), float(src_h))
        return (float(min_x), float(min_y), float(max_x + 1), float(max_y + 1))

    bx0, by0, bx1, by1 = find_bbox()
    bw, bh = bx1 - bx0, by1 - by0

    def render_icon(size, circle=False):
        out = bytearray(size * size * 4)
        pad_ratio = 0.90 if circle else 0.92
        scale = (size * pad_ratio) / max(bw, bh)
        off_x = (size - bw * scale) * 0.5
        off_y = (size - bh * scale) * 0.5
        for y in range(size):
            ly0 = by0 + (y - off_y) / scale
            ly1 = by0 + (y + 1.0 - off_y) / scale
            if ly1 <= by0 or ly0 >= by1:
                continue
            for x in range(size):
                lx0 = bx0 + (x - off_x) / scale
                lx1 = bx0 + (x + 1.0 - off_x) / scale
                if lx1 <= bx0 or lx0 >= bx1:
                    continue
                lr, lg, lb, la = sample(lx0, ly0, lx1, ly1)
                if la <= 1e-4:
                    continue
                idx = (y * size + x) * 4
                out[idx] = int(max(0, min(255, round(lr))))
                out[idx + 1] = int(max(0, min(255, round(lg))))
                out[idx + 2] = int(max(0, min(255, round(lb))))
                out[idx + 3] = int(max(0, min(255, round(la * 255.0))))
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
    print("Generated frameless transparent GOATEX Android launcher icons (mdpi..xxxhdpi).")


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

    pkg = json.load(open(os.path.join(ROOT, "package.json"), "r", encoding="utf-8"))
    app_ver = pkg.get("version", "3.0.0")
    ver_parts = [int(p) if p.isdigit() else 0 for p in app_ver.split(".")]
    while len(ver_parts) < 3:
        ver_parts.append(0)
    ver_code = str(ver_parts[0] * 10000 + ver_parts[1] * 100 + ver_parts[2])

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
            ver_code,
            "--version-name",
            app_ver,
            res_zip,
        ],
        env=env,
    )

    # 5. Compile Java sources targeting Java 17 bytecode for Android d8
    classes_dir = os.path.join(BUILD_OUT, "classes")
    os.makedirs(classes_dir, exist_ok=True)
    java_sources = []
    for root_d, _, files in os.walk(os.path.join(ANDROID_DIR, "src")):
        for fn in sorted(files):
            if fn.endswith(".java"):
                java_sources.append(os.path.join(root_d, fn))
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
        wrap_script_cmd(
            D8,
            [
                "--release",
                "--min-api",
                "26",
                "--lib",
                ANDROID_JAR,
                "--output",
                dex_dir,
                *class_files,
            ],
        ),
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
                KEYSTORE_PASS,
                "-keypass",
                KEYSTORE_PASS,
                "-dname",
                "CN=GOATEX MUSIC, O=Hyacinthe Guerdebaye Mouledjim, C=TD",
            ],
            env=env,
        )

    # 10. Sign APK with v1 + v2 + v3 schemes (required for Xender install on Android 8..16)
    final_apk = os.path.join(RELEASE_DIR, f"GOATEX-Music-v{app_ver}.apk")
    run(
        wrap_script_cmd(
            APKSIGNER,
            [
                "sign",
                "--ks",
                KEYSTORE_PATH,
                "--ks-key-alias",
                "goatex-music",
                "--ks-pass",
                f"pass:{KEYSTORE_PASS}",
                "--key-pass",
                f"pass:{KEYSTORE_PASS}",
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
        ),
        env=env,
    )

    # 11. Cryptographic signature verification
    run(wrap_script_cmd(APKSIGNER, ["verify", "--verbose", final_apk]), env=env)
    size_mb = os.path.getsize(final_apk) / (1024 * 1024)
    print(f"SUCCESS: Built & verified {final_apk} ({size_mb:.2f} MB)")


if __name__ == "__main__":
    main()
