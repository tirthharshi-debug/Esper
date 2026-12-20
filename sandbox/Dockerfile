FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive
ENV DISPLAY=:99
ENV RESOLUTION=1280x800x24
ENV TZ=Asia/Kolkata

RUN apt-get update && apt-get install -y --no-install-recommends \
    xvfb \
    x11-xserver-utils \
    xfce4-session \
    xfwm4 \
    xfce4-panel \
    xfce4-terminal \
    dbus-x11 \
    x11vnc \
    novnc \
    websockify \
    supervisor \
    xdotool \
    xclip \
    xsel \
    scrot \
    python3 \
    python3-fastapi \
    python3-uvicorn \
    python3-pil \
    python3-psutil \
    python3-bs4 \
    python3-requests \
    python3-gi \
    gir1.2-atspi-2.0 \
    at-spi2-core \
    wmctrl \
    curl \
    jq \
    tzdata \
    ca-certificates \
    && install -d -m 0755 /etc/apt/keyrings \
    && curl -fsSL https://packages.mozilla.org/apt/repo-signing-key.gpg -o /etc/apt/keyrings/packages.mozilla.org.asc \
    && echo "deb [signed-by=/etc/apt/keyrings/packages.mozilla.org.asc] https://packages.mozilla.org/apt mozilla main" > /etc/apt/sources.list.d/mozilla.list \
    && printf 'Package: *\nPin: origin packages.mozilla.org\nPin-Priority: 1000\n' > /etc/apt/preferences.d/mozilla \
    && apt-get update \
    && apt-get install -y --no-install-recommends firefox \
    && ln -sf /usr/bin/firefox /usr/bin/x-www-browser \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/* /var/cache/apt/archives/*

COPY supervisord.conf /etc/supervisor/conf.d/supervisord.conf
COPY agent_daemon.py /app/agent_daemon.py
COPY set_wallpaper.py /usr/local/bin/set_wallpaper.py
COPY firefox-policies.json /etc/firefox/policies/policies.json
COPY firefox-wrapper.sh /usr/local/bin/firefox

RUN mkdir -p /app /root/.config/xfce4 /etc/firefox/policies /root/Desktop /tmp/work \
    && ln -sfn /tmp/work /workspace \
    && chmod +x /usr/local/bin/firefox \
    && sed -i 's|^Exec=firefox|Exec=/usr/local/bin/firefox|g' /usr/share/applications/firefox*.desktop 2>/dev/null || true \
    && printf 'WebBrowser=firefox\n' > /root/.config/xfce4/helpers.rc \
    && ln -snf /usr/share/zoneinfo/Asia/Kolkata /etc/localtime \
    && echo "Asia/Kolkata" > /etc/timezone

EXPOSE 6080 8000

CMD ["/usr/bin/supervisord", "-c", "/etc/supervisor/conf.d/supervisord.conf"]