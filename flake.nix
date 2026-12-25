{
  description = "Amharic Fidel handwriting OCR — practice app + training pipeline";

  inputs.nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";

  outputs = { self, nixpkgs }:
    let
      systems = [ "x86_64-linux" "aarch64-linux" ];
      forAll = f: nixpkgs.lib.genAttrs systems f;

      pkgsFor = system: import nixpkgs { inherit system; };

      pyFor =
        pkgs: torchPkgs:
        pkgs.python3.withPackages (
          ps:
          torchPkgs ps
          ++ (with ps; [
            pillow
            numpy
            fonttools
            requests
            huggingface-hub
            onnx
            onnxruntime
          ])
        );

      mkStep =
        pkgs: py: name: script:
        {
          type = "app";
          program = toString (
            pkgs.writeShellScript "fidel-${name}" ''
              # scripts write to paths relative to the repo root
              root="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
              cd "$root"
              exec ${py}/bin/python training/${script} "$@"
            ''
          );
        };
    in
    {
      devShells = forAll (
        system:
        let
          pkgs = pkgsFor system;
          py = pyFor pkgs (ps: with ps; [ torch torchvision ]);
        in
        {
          default = pkgs.mkShell {
            packages = [ py pkgs.gnumake ];
            shellHook = ''
              echo "amharic-ocr dev shell (CPU)"
              echo "  nix run .#assets .#data .#train .#eval .#export  — or —  make assets data train eval export"
            '';
          };
        }
      );

      apps = forAll (
        system:
        let
          pkgs = pkgsFor system;
          py = pyFor pkgs (ps: with ps; [ torch torchvision ]);
          step = mkStep pkgs py;
        in
        {
          assets = step "assets" "download_assets.py";
          data = step "data" "generate_dataset.py";
          train = step "train" "train.py";
          eval = step "eval" "evaluate.py";
          export = step "export" "export_onnx.py";
        }
        // nixpkgs.lib.optionalAttrs (system == "x86_64-linux") {
          # GPU training: FHS env + upstream PyPI wheels (the linux torch
          # wheel already bundles CUDA — nothing compiles). First run
          # bootstraps .venv via uv; afterwards `make` picks it up
          # automatically. Requires an NVIDIA driver installed
          # (NixOS: /run/opengl-driver is passed through).
          cuda =
            let
              fhs = pkgs.buildFHSEnv {
                name = "fidel-cuda";
                targetPkgs =
                  p: with p; [
                    uv
                    git
                    gnumake
                    stdenv.cc.cc.lib
                    zlib
                    openssl
                    libGL
                    glib
                  ];
                runScript = pkgs.writeShellScript "fidel-cuda" ''
                  root="$(git rev-parse --show-toplevel 2>/dev/null || pwd)"
                  cd "$root"
                  if [ ! -x .venv/bin/python ]; then
                    echo "bootstrapping .venv via uv (first run only)…"
                    uv venv --python 3.13 .venv
                    uv pip install --python .venv/bin/python -r training/requirements.txt
                  fi
                  # NVIDIA driver libs (libcuda.so) live outside the FHS env on NixOS
                  export LD_LIBRARY_PATH="/run/opengl-driver/lib''${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
                  . .venv/bin/activate
                  echo "fidel-cuda ready — e.g. 'make data train eval export' or 'python training/train.py'"
                  exec bash "$@"
                '';
              };
            in
            {
              type = "app";
              program = "${fhs}/bin/fidel-cuda";
            };

          # serve the app without docker
          web = {
            type = "app";
            program = toString (
              pkgs.writeShellScript "fidel-web" ''
                exec ${pkgs.python3}/bin/python -m http.server 8080 --directory ${./web}
              ''
            );
          };
        }
      );
    };
}
