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
        // nixpkgs.lib.optionalAttrs (system == "x86_64-linux") {
          # GPU shell: official CUDA wheels via torch-bin (unfree license).
          cuda =
            let
              pkgsU = import nixpkgs {
                inherit system;
                config.allowUnfree = true;
              };
              pyCuda = pyFor pkgsU (ps: with ps; [ torch-bin torchvision-bin ]);
            in
            pkgsU.mkShell {
              packages = [ pyCuda pkgsU.gnumake ];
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
