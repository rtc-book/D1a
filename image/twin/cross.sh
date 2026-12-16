# The compiler's prefix and pkg-config's folders for TARGETARCH, for the
# Dockerfile's qemu and twin stages.
case $TARGETARCH in
  amd64) CROSS=x86_64-linux-gnu- libs=x86_64-linux-gnu ;;
  arm64) CROSS=aarch64-linux-gnu- libs=aarch64-linux-gnu ;;
  *) echo "no build for $TARGETARCH" >&2; exit 1 ;;
esac
export PKG_CONFIG=pkg-config PKG_CONFIG_LIBDIR=/usr/lib/$libs/pkgconfig:/usr/share/pkgconfig
