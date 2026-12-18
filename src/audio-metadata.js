/* UKR Cinema — standalone audio metadata helpers.
 * No network access, analytics, playback gating, or third-party dependencies.
 * UMD for browser, Android WebView, Android TV WebView, and Node.js tests.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.UKRCinemaAudio = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  function codecName(value) {
    var valueText = String(value || '').toLowerCase().replace(/[_ ]/g, '-');
    if (/^(aac|aac-lc|aac-he|aacp|mp4a\.40\.(2|5|29)|audio\/(aac|aacp))$/.test(valueText)) return 'AAC';
    if (/^(ec-3|eac3|e-ac-?3|audio\/x-eac3)$/.test(valueText)) return 'Dolby Digital Plus';
    if (/^(ac-3|ac3|audio\/x-ac3)$/.test(valueText)) return 'Dolby Digital';
    if (/^(truehd|mlpa|audio\/x-true-hd)$/.test(valueText)) return 'Dolby TrueHD';
    if (/^(dts|dtsc|audio\/x-dts)$/.test(valueText)) return 'DTS';
    if (/^(dtsh|dts-hd|dts-hd-ma)$/.test(valueText)) return 'DTS-HD';
    if (/^(opus|audio\/x-opus)$/.test(valueText)) return 'Opus';
    if (/^(flac|audio\/x-flac)$/.test(valueText)) return 'FLAC';
    if (/^(mp3|mp4a\.6b|mp4a\.69)$/.test(valueText)) return 'MP3';
    if (valueText === 'mp2') return 'MP2';
    if (/^(pcm|lpcm)$/.test(valueText)) return 'PCM';
    return '';
  }

  function normalizeTrack(track) {
    if (!track || typeof track !== 'object') return null;
    if (/video|subtitle/i.test(String(track.type || track.Type || ''))) return null;

    var codec = codecName(track.codec || track.audioCodec || track.audio_codec || track.Codec);
    var rawChannels = track.channels !== undefined ? track.channels :
      (track.Channels !== undefined ? track.Channels : track.channel_count);
    var layout = String(track.channelLayout || track.channel_layout || '').toLowerCase();
    var channels = '';

    if (/^(mono|stereo|5\.1|5\.1\(side\)|7\.1)$/.test(layout)) {
      channels = layout === 'mono' ? 'Mono' : layout === 'stereo' ? 'Stereo' : layout.indexOf('5.1') === 0 ? '5.1' : '7.1';
    }
    if (!channels && /^(1\.0|2\.0|5\.1|7\.1)$/.test(String(rawChannels))) {
      channels = String(rawChannels) === '1.0' ? 'Mono' : String(rawChannels) === '2.0' ? 'Stereo' : String(rawChannels);
    }
    if (!channels && /^\d{1,2}$/.test(String(rawChannels))) {
      var count = Number(rawChannels);
      if (count >= 1 && count <= 32) channels = count + (count === 1 ? ' канал' : count <= 4 ? ' канали' : ' каналів');
    }

    var profile = String(track.profile || '').toLowerCase();
    var joc = /\/joc$/i.test(String(rawChannels || '')) || /^(joc|eac3-joc|dolby-atmos)$/.test(profile);
    if (joc && codec === 'Dolby Digital Plus') codec += ' / Atmos';

    if (!codec && !channels) return null;
    return { codec: codec, channels: channels, label: [codec, channels].filter(Boolean).join(' · ') };
  }

  function parseHlsMasterPlaylist(source) {
    if (typeof source !== 'string' || source.length > 65536 || source.indexOf('#EXTM3U') !== 0) return null;
    var lines = source.split(/\r?\n/);
    var codecs = [];
    var audioChannels = [];
    var hasAudioGroup = false;
    var uncertain = false;

    lines.forEach(function (line) {
      var stream = /^#EXT-X-STREAM-INF:/.test(line);
      var codecMatch = /(?:^|[, :])CODECS="([^"]+)"/.exec(line);
      if (stream && !codecMatch) uncertain = true;
      if (codecMatch) {
        codecMatch[1].split(',').forEach(function (item) {
          var token = item.trim();
          var name = codecName(token);
          if (name && codecs.indexOf(name) < 0) codecs.push(name);
          else if (!name && !/^(avc[13]|hev1|hvc1|av01|vp0[89]|dvhe|dvh1|dva1|dav1|wvtt|stpp)(\.|$)/i.test(token)) uncertain = true;
        });
      }
      if (/^#EXT-X-MEDIA:/.test(line) && /(?:^|[:,])TYPE=AUDIO(?:,|$)/.test(line)) {
        hasAudioGroup = true;
        var channelMatch = /(?:^|,)CHANNELS="([^"]+)"/.exec(line);
        if (channelMatch && audioChannels.indexOf(channelMatch[1]) < 0) audioChannels.push(channelMatch[1]);
      }
    });

    if (uncertain || codecs.length !== 1) return null;
    var channelValue = hasAudioGroup && audioChannels.length === 1 ? audioChannels[0] : '';
    var normalized = normalizeTrack({ channels: channelValue });
    var codec = codecs[0];
    if (/\/JOC$/i.test(channelValue) && codec === 'Dolby Digital Plus') codec += ' / Atmos';
    return { codec: codec, channels: normalized ? normalized.channels : '', label: [codec, normalized && normalized.channels].filter(Boolean).join(' · ') };
  }

  function summarizeTracks(tracks, maxItems) {
    var unique = [];
    var limit = typeof maxItems === 'number' ? Math.max(1, Math.min(10, maxItems)) : 3;
    (Array.isArray(tracks) ? tracks : []).slice(0, 256).forEach(function (track) {
      var item = normalizeTrack(track);
      if (item && unique.indexOf(item.label) < 0) unique.push(item.label);
    });
    if (!unique.length) return '';
    return 'Аудіодоріжки: ' + unique.slice(0, limit).join('; ') + (unique.length > limit ? '; …' : '');
  }

  return {
    codecName: codecName,
    normalizeTrack: normalizeTrack,
    parseHlsMasterPlaylist: parseHlsMasterPlaylist,
    summarizeTracks: summarizeTracks
  };
}));
