// 再生用PCMを共有し、音源が変わった時だけ波形データを生成する。
function createElectronPreviewWaveform() {
  var buffer = null;
  var state = { data: null, status: 'empty' };
  return {
    reset: function() {
      buffer = null;
      state = { data: null, status: 'empty' };
    },
    sync: function(audio) {
      var nextBuffer = audio.decodedBuffer;
      if (!nextBuffer) {
        buffer = null;
        state = { data: null, status: audio.loadState };
      } else if (nextBuffer !== buffer) {
        buffer = nextBuffer;
        try {
          state = { data: createOffsetWaveformData(buffer), status: 'ready' };
        } catch (e) {
          state = { data: null, status: 'error' };
        }
      }
      return state;
    }
  };
}
