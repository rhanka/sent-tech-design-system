#!/usr/bin/env bash
set -euo pipefail

# Run from the repository root. Keep the font set independent of host fonts.
fonts=tmp/eval-lineage-fonts
archive="$fonts/fonts.deb"
mkdir -p "$fonts"
curl --fail --silent --show-error --location \
  https://deb.debian.org/debian/pool/main/f/fonts-liberation/fonts-liberation_2.1.5-3_all.deb \
  --output "$archive"
echo "3d5c47480067b9615f6bf9b0eda6eefcab9d837af609827015445e8e759b5b8c  $archive" | sha256sum --check --status
dpkg-deb --extract "$archive" "$fonts"
cat > "$fonts/fonts.conf" <<'EOF'
<?xml version="1.0"?>
<!DOCTYPE fontconfig SYSTEM "urn:fontconfig:fonts.dtd">
<fontconfig>
  <dir prefix="relative">usr/share/fonts/truetype/liberation</dir>
  <cachedir prefix="xdg">fontconfig</cachedir>
  <alias><family>Arial</family><prefer><family>Liberation Sans</family></prefer></alias>
  <alias><family>sans-serif</family><prefer><family>Liberation Sans</family></prefer></alias>
  <alias><family>serif</family><prefer><family>Liberation Serif</family></prefer></alias>
  <alias><family>monospace</family><prefer><family>Liberation Mono</family></prefer></alias>
  <match target="pattern">
    <edit name="family" mode="append_last"><string>Liberation Sans</string></edit>
  </match>
</fontconfig>
EOF
