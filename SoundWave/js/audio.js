"use strict";
Studio.audio = (() => {
    let context, gain, source, buffer = null,
        offset = 0,
        started = 0,
        muted = false,
        channelMode = 'stereo',
        routeNodes = [];

    let state = 'Idle',
        version = 0;

    function prepare() {
        if (context) return context;
        const AudioEngine = window.AudioContext || window.webkitAudioContext;
        if (!AudioEngine) throw Error('Web Audio is unavailable in this browser.');
        context = new AudioEngine();
        gain = context.createGain();
        gain.connect(context.destination);
        volume();
        return context;
    }

    function volume() {
        if (gain) gain.gain.value = muted ? 0 : Number(el('volume').value) / 100;
    }

    function position() {
        if (!source) return offset;
        return Math.min(buffer.duration, offset + context.currentTime - started);
    }

    function clearRouting() {
        for (const node of routeNodes) node.disconnect();
        routeNodes = [];
    }

    // A source can only be started once. Detach its callback before replacing it.
    function detach() {
        version++;
        if (!source) {
            clearRouting();
            return;
        }
        source.onended = null;
        source.stop();
        source.disconnect();
        source = null;
        clearRouting();
    }

    function load(next) {
        detach();
        buffer = next;
        offset = 0;
        channelMode = 'stereo';
        state = buffer ? 'Ready' : 'Idle';
        Studio.refresh();
    }

    function setChannelMode(mode) {
        if (!['stereo', 'left', 'right'].includes(mode)) return;
        if (mode !== 'stereo' && buffer?.numberOfChannels !== 2) return;
        channelMode = mode;
        if (source || state === 'Starting') {
            play(position());
        }
        Studio.refresh();
    }

    function connectOutput() {
        if (channelMode === 'stereo' || buffer.numberOfChannels !== 2) {
            source.connect(gain);
            return;
        }

        const splitter = context.createChannelSplitter(2);
        const merger = context.createChannelMerger(2);
        const selectedChannel = channelMode === 'left' ? 0 : 1;

        source.connect(splitter);
        splitter.connect(merger, selectedChannel, 0);
        splitter.connect(merger, selectedChannel, 1);
        merger.connect(gain);

        routeNodes = [splitter, merger];
    }

    async function play(start = offset) {
        if (!buffer) return;
        detach();
        offset = start >= buffer.duration ? 0 : start;
        const ticket = version;
        state = 'Starting';
        Studio.refresh();

        try {
            if (context.state !== 'running') await context.resume();
            if (ticket !== version) return;

            source = context.createBufferSource();
            source.buffer = buffer;
            connectOutput();

            source.onended = () => {
                if (ticket !== version || !source) return;
                source.disconnect();
                source = null;
                clearRouting();
                offset = buffer.duration;
                state = 'Ended';
                Studio.refresh();
            };

            started = context.currentTime;
            source.start(started, offset);
            state = 'Playing';
        } catch {
            if (ticket !== version) return;
            detach();
            state = 'Paused';
            message('Playback could not start. Check your audio output and browser permissions.');
        }
        Studio.refresh();
    }

    function pause() {
        offset = position();
        detach();
        state = 'Paused';
        Studio.refresh();
    }

    function stop() {
        detach();
        offset = 0;
        state = 'Stopped';
        Studio.refresh();
    }

    function seek(seconds) {
        if (!buffer) return;
        const next = Math.max(0, Math.min(buffer.duration, seconds));
        if ((source || state === 'Starting') && next < buffer.duration) return play(next);
        detach();
        offset = next;
        state = offset === buffer.duration ? 'Ended' : 'Paused';
        Studio.refresh();
    }

    function release() {
        load(null);
        if (gain) gain.disconnect();
        if (context && context.state !== 'closed') context.close().catch(() => {});
        context = gain = null;
    }

    return {
        prepare,
        load,
        play,
        pause,
        stop,
        seek,
        release,
        position,
        volume,
        setChannelMode,
        get channelMode() {
            return channelMode;
        },
        get buffer() {
            return buffer;
        },
        get state() {
            return state;
        },
        get muted() {
            return muted;
        },
        set muted(value) {
            muted = value;
            volume();
        }
    };
})();
