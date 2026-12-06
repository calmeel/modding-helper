// One analysis decoder/cache per window, shared by the full-song and preview views.
// Playback keeps its own Web Audio buffer.
var electronSpectrogramSource = null;
function getElectronSpectrogramSource() {
  if (electronSpectrogramSource) return electronSpectrogramSource;
  var url = null, promise = null, buffer = null, status = 'empty';
  var requestId = 0, fetchController = null, channel = 0, colorMap = 'spek';
  var listeners = new Set();
  try { if (localStorage.getItem('moddingHelperSpectrogramColor') === 'alt') colorMap = 'alt'; } catch (e) {}
  var cancel = function() {
    if (fetchController) { fetchController.abort(); fetchController = null; }
    if (requestId) window.electronAPI.cancelSpectrogramAudio(requestId);
  };
  window.addEventListener('beforeunload', cancel);
  var notify = function() { listeners.forEach(function(listener) { listener(); }); };
  electronSpectrogramSource = {
    sync: function(nextUrl) {
      nextUrl = nextUrl || null;
      if (url === nextUrl) return;
      cancel(); requestId++;
      url = nextUrl; promise = null; buffer = null; channel = 0;
      status = url ? 'idle' : 'empty';
    },
    snapshot: function() { return { url: url, buffer: buffer, status: status, channel: channel, colorMap: colorMap }; },
    load: function(nextUrl) {
      this.sync(nextUrl);
      if (promise) return promise;
      if (!url) return Promise.reject(new Error('No audio'));
      var token = ++requestId, sourceUrl = url;
      status = 'loading';
      fetchController = new AbortController();
      promise = fetch(sourceUrl, { signal: fetchController.signal }).then(function(response) {
        if (!response.ok) throw new Error('Could not read audio');
        return response.arrayBuffer();
      }).then(function(bytes) {
        if (token !== requestId) throw Object.assign(new Error('Stale audio'), { name: 'AbortError' });
        return window.electronAPI.decodeSpectrogramAudio(bytes, token);
      }).then(function(pcm) {
        if (token !== requestId) throw Object.assign(new Error('Stale audio'), { name: 'AbortError' });
        buffer = { sampleRate: pcm.sampleRate, length: pcm.length, numberOfChannels: pcm.numberOfChannels,
          getChannelData: function(index) { return pcm.channels[index]; } };
        status = 'ready'; fetchController = null;
        return buffer;
      }).catch(function(error) {
        if (token === requestId) { buffer = null; status = 'error'; fetchController = null; }
        throw error;
      });
      return promise;
    },
    setChannel: function(value) {
      if (!Number.isInteger(value) || value < 0 || value >= (buffer ? buffer.numberOfChannels : 1) || value === channel) return;
      channel = value; notify();
    },
    setColorMap: function(value) {
      value = value === 'alt' ? 'alt' : 'spek';
      if (colorMap === value) return;
      colorMap = value;
      try { localStorage.setItem('moddingHelperSpectrogramColor', value); } catch (e) {}
      notify();
    },
    subscribe: function(listener) { listeners.add(listener); return function() { listeners.delete(listener); }; }
  };
  return electronSpectrogramSource;
}
