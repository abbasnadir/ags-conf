# What distributions don't have as a package, from the projects themselves. Used by install.sh.
# Every download is a fixed version with its checksum. To update one, change both.

prefix=/usr/local
record=$prefix/share/ags-shell

ags_url=https://github.com/Aylur/ags/releases/download/v3.1.2/ags-v3.1.2.tar.gz
ags_sum=cefed61736acdd0d15fcc191191309d1072dbfb0fe0062b43e5d9730b5408297
astal_url=https://github.com/Aylur/astal/archive/c1d07137bddac97ddbbfd05a3f7aadd61436c5bc.tar.gz
astal_sum=4e5be773417fd1a267b9b93a729abef6572dbfcc059b1ef457530ebdb86d1653
appmenu_url=https://gitlab.com/vala-panel-project/vala-panel-appmenu/-/archive/26.12.1/vala-panel-appmenu-26.12.1.tar.gz
appmenu_sum=6b8ce5c5e1d0669290b6dae69ba66d44ef9c2aa0cec3f7088de56591c6a8d824
matugen_url=https://github.com/InioX/matugen/releases/download/v4.2.0/matugen-4.2.0-x86_64.tar.gz
matugen_sum=a2e3b50e49ed6439999ba3c252ed04fabd98ee4e9d12e5e5dff2e66370569751
icons_url='https://raw.githubusercontent.com/google/material-design-icons/10ecc14790612ca8fd164e3f4ffe9c16fc50d5b7/variablefont/MaterialSymbolsRounded%5BFILL,GRAD,opsz,wght%5D.ttf'
icons_sum=7e74e36533ccee12c2b81e75bfcf3ccf123d3bb7e7e46d65d94445f23db0c97c
text_url='https://raw.githubusercontent.com/google/fonts/fa826bb2a3e26df8c1bee99351fc0d039aeed7d2/ofl/googlesansflex/GoogleSansFlex%5BROND,opsz,slnt,wdth,wght%5D.ttf'
text_sum=a9ac770798857d5e8ac593ced42b22e40a7c08cec98319f92b0eccc2783a77ba

sass_version=2.3.0
sass_sum() {
    case "$1" in
        x64) echo 984ea3cd59de90485452afba0676abcce7e7bc218c37257c81271fa7e34cd268 ;;
        x64-musl) echo 8d9a4a6bce7af468bd65f9c2198e6e410d531018883aa38d2ba44999d9054afe ;;
        arm64) echo 18766acee2d07ad02a60177740948d075284c44d9b94bf37eff25a261f6d6e79 ;;
        arm64-musl) echo 45be3f2e76cabcee6f0f51d25048a40f863344c744348b434c91a268f1ef513b ;;
    esac
}

download() {
    bar=-sS
    [ ! -t 2 ] || bar=--progress-bar
    curl -fL --retry 3 $bar -o "$3" "$1" || return 1
    [ "$(sha256sum "$3" | cut -d ' ' -f 1)" = "$2" ] || {
        echo "The checksum of $1 is wrong, so it is not used." >&2
        rm -f "$3"
        return 1
    }
}

# Unpacks into a folder of that name, whatever the archive calls it
unpack() {
    mkdir -p "$work/$3"
    download "$1" "$2" "$work/$3.tar.gz" && tar -xzf "$work/$3.tar.gz" -C "$work/$3" --strip-components=1
}

# Builds a folder and installs it. What went wrong is in the log.
build() {
    printf '  %s\n' "$1"
    folder=$2
    shift 2
    (
        cd "$folder" &&
            meson setup build --prefix "$prefix" --libdir lib --buildtype release --wrap-mode nofallback "$@" &&
            meson compile -C build
    ) >>"$log" 2>&1 &&
        as_root meson install -C "$folder/build" --no-rebuild >>"$log" 2>&1 &&
        grep -v '^#' "$folder/build/meson-logs/install-log.txt" >>"$work/files"
}

# AGS 3, and the parts of Astal that the shell uses. Goes to /usr/local, where no package manager puts anything.
build_ags() {
    # Not all distributions look for libraries in there, so each one knows where the others are.
    export LDFLAGS="-Wl,-rpath,$prefix/lib ${LDFLAGS:-}"
    export PKG_CONFIG_PATH="$prefix/lib/pkgconfig${PKG_CONFIG_PATH:+:$PKG_CONFIG_PATH}"
    export XDG_DATA_DIRS="$prefix/share:${XDG_DATA_DIRS:-/usr/share}"
    export GI_TYPELIB_PATH="$prefix/lib/girepository-1.0"
    # Gentoo only has it with a version in the name.
    command -v valac >/dev/null || VALAC=$(ls /usr/bin/valac-* 2>/dev/null | tail -1)
    [ -z "${VALAC:-}" ] || export VALAC

    unpack "$ags_url" "$ags_sum" ags && unpack "$astal_url" "$astal_sum" astal &&
        unpack "$appmenu_url" "$appmenu_sum" appmenu || return 1

    : >"$work/files"
    build appmenu-glib-translator "$work/appmenu/subprojects/appmenu-glib-translator" &&
        build astal-io "$work/astal/lib/astal/io" &&
        build astal4 "$work/astal/lib/astal/gtk4" || return 1
    for part in apps battery hyprland mpris notifd powerprofiles tray; do
        build "astal-$part" "$work/astal/lib/$part" -Dcli=false || return 1
    done
    build astal-bluetooth "$work/astal/lib/bluetooth" &&
        build astal-wireplumber "$work/astal/lib/wireplumber" &&
        build ags "$work/ags" || return 1

    # The libraries are loaded by name, and only some distributions look for them in there.
    as_root ldconfig >>"$log" 2>&1
    if [ -d /etc/ld.so.conf.d ] && ! as_root ldconfig -p | grep libastal-io >/dev/null; then
        echo "$prefix/lib" | as_root tee /etc/ld.so.conf.d/ags-shell.conf >/dev/null
        as_root ldconfig
    fi
    as_root glib-compile-schemas "$prefix/share/glib-2.0/schemas" >>"$log" 2>&1
    as_root mkdir -p "$record"
    # To delete it again: sudo xargs -d '\n' rm < /usr/local/share/ags-shell/files
    as_root cp "$work/files" "$record/files"
    as_root chmod 644 "$record/files"
}

sass_system() {
    case "$(uname -m)" in
        x86_64) machine=x64 ;;
        aarch64) machine=arm64 ;;
        *) return 1 ;;
    esac
    [ -z "$(ls /lib/ld-musl-* 2>/dev/null)" ] || machine=$machine-musl
    echo "$machine"
}

get_sass() {
    system=$(sass_system) || return 1
    unpack "https://github.com/sass/dart-sass/releases/download/$sass_version/dart-sass-$sass_version-linux-$system.tar.gz" "$(sass_sum "$system")" sass || return 1
    as_root mkdir -p "$prefix/lib" "$prefix/bin"
    as_root rm -rf "$prefix/lib/dart-sass"
    as_root cp -r "$work/sass" "$prefix/lib/dart-sass"
    as_root chown -R 0:0 "$prefix/lib/dart-sass"
    as_root ln -sf ../lib/dart-sass/sass "$prefix/bin/sass"
}

# Only made for PCs with an Intel or AMD processor and glibc
matugen_runs() {
    [ "$(uname -m)" = x86_64 ] && [ -z "$(ls /lib/ld-musl-* 2>/dev/null)" ]
}

get_matugen() {
    download "$matugen_url" "$matugen_sum" "$work/matugen.tar.gz" || return 1
    tar -xzf "$work/matugen.tar.gz" -C "$work" matugen && "$work/matugen" --version >/dev/null || return 1
    as_root install -Dm755 "$work/matugen" "$prefix/bin/matugen"
}

get_font() {
    fonts="${XDG_DATA_HOME:-$HOME/.local/share}/fonts/ags-shell"
    mkdir -p "$fonts"
    download "$1" "$2" "$work/$3" && mv "$work/$3" "$fonts/$3" && fc-cache "$fonts"
}
