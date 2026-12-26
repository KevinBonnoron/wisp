{
  description = "wisp — Selkies launcher development environment";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { self, nixpkgs }:
    let
      system = "x86_64-linux";
      pkgs = nixpkgs.legacyPackages.${system};
      # Go 1.27.5 fixes GO-2026-7052 (net/http) and others; the pinned nixpkgs ships 1.27.3.
      go = pkgs.go_1_27.overrideAttrs (old: rec {
        version = "1.27.5";
        src = pkgs.fetchurl {
          url = "https://go.dev/dl/go${version}.src.tar.gz";
          hash = "sha256-cri6xmlmaxpycG8HA7q/iTbzFhg6/UzcR5rbKlmzR3k=";
        };
      });
      gstPlugins = with pkgs.gst_all_1; [
        gstreamer
        gst-plugins-base
        gst-plugins-good
        gst-plugins-bad
        gst-libav
      ];
    in
    {
      devShells.${system}.default = pkgs.mkShell {
        packages = [ go ] ++ (with pkgs; [
          bun
          gopls
          delve
          govulncheck
          go-task
          watchexec
          lefthook
          docker-client
          docker-compose

          # Desktop client: Wails 3 builds against the system webview.
          pkg-config
          gtk4
          webkitgtk_6_0
          glib-networking
        ]) ++ gstPlugins;

        # WebKitGTK loads TLS and media codecs as plugins.
        GIO_EXTRA_MODULES = "${pkgs.glib-networking}/lib/gio/modules";
        GST_PLUGIN_SYSTEM_PATH_1_0 = pkgs.lib.makeSearchPath "lib/gstreamer-1.0" (map pkgs.lib.getLib gstPlugins);

        shellHook = ''
          if [ -z "$CI" ]; then
            if [ ! -d "$PWD/node_modules" ]; then
              echo "→ Installing JS dependencies..."
              bun install
            fi
            if [ -d "$PWD/.git" ] && [ ! -f "$PWD/.git/hooks/pre-commit" ]; then
              lefthook install
            fi
          fi
        '';
      };
    };
}
