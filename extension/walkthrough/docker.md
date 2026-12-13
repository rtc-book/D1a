# Install and start Docker Desktop

## Windows

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) for Windows, the AMD64 version (ARM64 on a computer with an Arm processor). Keep **Use WSL 2** selected. Installing it needs an administrator account. Restart when it asks.
2. Start Docker Desktop, accept the agreement, and skip signing in. If it asks to install or update WSL, do so and restart.
3. Wait until Docker Desktop shows **Engine running**.

## macOS

1. Install [Docker Desktop](https://www.docker.com/products/docker-desktop/) for Mac, the Apple Silicon or Intel version. **Apple menu** > **About This Mac** shows which chip your Mac has. Drag **Docker** to **Applications**.
2. Open Docker, accept the agreement and the recommended settings, and skip signing in.
3. Wait until Docker Desktop shows **Engine running**.

## Linux (not yet tested)

Install [Docker Engine](https://docs.docker.com/engine/install/). Add yourself to the `docker` group with `sudo usermod -aG docker $USER`, then log out and back in.

If Docker Desktop isn't running when you get the workspace, **RTC Book: Get the Workspace** starts it and waits for it.
