# Everything the shell needs, for NixOS 26.11 or newer. Copy this file next to your configuration.nix, add ./nixos.nix
# to its "imports" and rebuild. Then run install.sh, which connects the shell to your Hyprland config.
# Your own settings win over the ones in here. The versions are the same as in build.sh.
{ config, lib, pkgs, ... }:
let
  system = pkgs.stdenv.hostPlatform.system;

  agsSource = fetchTarball {
    url = "https://github.com/Aylur/ags/archive/v3.1.2.tar.gz";
    sha256 = "12y4m4dh0cg34blcglz7q7c60f2mydwr64kdc5jhrdpy4pnfrkdl";
  };
  astalSource = fetchTarball {
    url = "https://github.com/Aylur/astal/archive/c1d07137bddac97ddbbfd05a3f7aadd61436c5bc.tar.gz";
    sha256 = "0v780n3lz6v6bb5smffwxca4d7v2qqmiqjcx8f0andi632pkcn5i";
  };

  # Astal only comes as a flake. Called like this, it works without turning them on.
  flake = (import "${astalSource}/flake.nix").outputs {
    self = flake;
    nixpkgs = {
      inherit lib;
      legacyPackages.${system} = pkgs;
    };
  };
  astal = flake.packages.${system};

  ags = pkgs.callPackage "${agsSource}/nix" {
    version = "3.1.2";
    inherit (astal) astal3 astal4;
    astal-io = astal.io;
    extraPackages = with astal; [ apps battery bluetooth hyprland mpris notifd powerprofiles tray wireplumber ] ++ (with pkgs; [
      gdk-pixbuf
      glib-networking
      gtk4-layer-shell
      gtksourceview5
      libsecret
      networkmanager
      webkitgtk_6_0
    ]);
  };

  textFont = pkgs.runCommand "google-sans-flex" {
    file = pkgs.fetchurl {
      name = "GoogleSansFlex.ttf";
      url = "https://raw.githubusercontent.com/google/fonts/fa826bb2a3e26df8c1bee99351fc0d039aeed7d2/ofl/googlesansflex/GoogleSansFlex%5BROND,opsz,slnt,wdth,wght%5D.ttf";
      sha256 = "a9ac770798857d5e8ac593ced42b22e40a7c08cec98319f92b0eccc2783a77ba";
    };
  } "install -Dm644 $file $out/share/fonts/truetype/GoogleSansFlex.ttf";
in
{
  programs.hyprland.enable = lib.mkDefault true;
  networking.networkmanager.enable = lib.mkDefault true;
  hardware.bluetooth.enable = lib.mkDefault true;
  services.upower.enable = lib.mkDefault true;
  services.power-profiles-daemon.enable = lib.mkDefault (!config.services.tlp.enable);
  services.gnome.gnome-keyring.enable = lib.mkDefault true;
  services.pipewire = {
    enable = lib.mkDefault true;
    pulse.enable = lib.mkDefault true;
    alsa.enable = lib.mkDefault true;
  };
  fonts.packages = [ pkgs.material-symbols textFont ];

  # Leave out what you don't want. The shell needs the first five lines.
  environment.systemPackages = with pkgs; [
    ags
    adwaita-icon-theme
    dart-sass
    gjs
    wl-clipboard
    bluez
    brightnessctl
    cliphist
    grim
    hypridle
    hyprlock
    hyprpicker
    hyprsunset
    kitty
    libqalculate
    matugen
    satty
    slurp
    awww
    xdg-utils
  ];
}
