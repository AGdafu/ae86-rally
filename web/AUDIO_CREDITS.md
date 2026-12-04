# Audio assets and licenses

This build uses recorded audio assets only. The earlier oscillator/noise-based vehicle audio has been removed from runtime code.

Current surface drift/slide runtime gains: asphalt `0.04 / 0.02`, grass `0.05 / 0.02`, gravel `0.10 / 0.05`.

## AE86 re-audition set (v29)

- Source pack: muted.io “Performance Cars”, 68 field recordings, 96 kHz / 24-bit stereo, released under CC0: https://muted.io/performance-cars/
- Ten source recordings were selected after measuring duration, peak level, spectral centroid, flatness and rolloff: `006`, `018`, `029`, `002`, `050`, `056`, `041`, `025`, `067`, `068`.
- Runtime audition files: `dist/audio/audition/previews/ae86-new-1.mp3` through `ae86-new-10.mp3`.
- Processing is limited to a 45 Hz high-pass, 12.5 kHz low-pass, loudness normalization near -18 LUFS, a 30 ms entry fade, 48 kHz stereo conversion and 160 kbps MP3 preview encoding. The candidates are separate real recordings; they are not pitch-shifted duplicates or synthesized sounds.
- The user selected candidate 1 (`006`). Runtime file: `dist/audio/engine/ae86/selected-performance-006-loop.wav`, rebuilt as an 8.08-second 48 kHz stereo PCM loop with a 350 ms cyclic crossfade and approximately -18 LUFS loudness.
- Runtime independent gain: AE86 `1.5`; Rally1 `0.3`.

## AE86 engine

- File: `dist/audio/engine/ae86/light-game-engine.wav`
- Source: `public/sfx/engine/loop_1_0.wav` from the open-source Border Run game, originally credited as OpenGameArt “racing car engine sound loops”.
- Repository: https://github.com/yashimosh/border-run
- License: CC0 1.0, as recorded in the repository's `CREDITS.md`.
- Runtime use: a lightweight single game-engine loop with playback-rate and low-pass adjustment. The gain fades to silence while stationary with no throttle or boost.

### User-supplied AE86 replacement (v25)

- Runtime file: `dist/audio/engine/ae86/user-honda-idle-loop.wav`.
- Source package: `AE86_Honda_CC0_preview_pack.zip`, supplied by the user.
- Original recording: “Honda Engine Start and Rev.wav” by thepodcastdoctor, Freesound 487553, CC0 1.0.
- Processing: the startup and later rev bursts are excluded from the continuous driving loop; the stable section around 2.0–9.2 seconds is retained, high/low-pass safety filtered, normalized to about -18.5 LUFS, and closed with a 180 ms tail-to-head crossfade.

## Rally1 engine

- File: `dist/audio/engine/rally1/selected-rally-2-clean.wav`
- Source: ESC-50 recording `4-176631-A-43.wav` (Peugeot 206 interior accelerating/racing), selected as audition candidate 2.
- Repository: https://github.com/karolpiczak/ESC-50
- Runtime edit: only the clean early engine section is retained; the later horn/bridge passage is removed. Playback-rate follows RPM and the shift envelope briefly dips without a silent gap.

### User-supplied Rally1 replacement (v25)

- Runtime file: `dist/audio/engine/rally1/user-4age-rally-loop.wav`.
- Source package: `4AGE_Rally_CC0_preview_pack.zip`, supplied by the user.
- Original recording: “4A-GE Engine Loop 2” by qopsinonstudios, Freesound 509627, CC0 1.0.
- Processing: original preview measured about -4.2 LUFS with +1.6 dBFS true peak. The runtime copy is safety filtered, normalized to -16.0 LUFS, and rebuilt with a 140 ms tail-to-head crossfade; measured true peak after processing is about -9.8 dBFS.

### Rally replacement audition (v19)

- Five new candidates are real recordings from the official ESC-50 GitHub repository; no oscillator or synthesized engine layer is used.
- Candidate 1: `2-106014-A-44.wav`, “samurai_engine.wav” by Corsica_S, CC BY.
- Candidate 2: `2-106015-A-44.wav`, “samurai_tailpipe.wav” by Corsica_S, CC BY.
- Candidates 3–4: `3-141240-A-44.wav` and `3-141240-B-44.wav`, “Renault 19 underhood acceleration” by lovretta, CC0.
- Candidate 5: `5-232272-A-44.wav`, “Idle and Rev - Engine.wav” by wikusv, CC BY.
- Repository and per-clip ledger: https://github.com/karolpiczak/ESC-50
- Audition processing is limited to a shared high/low-pass safety band and loudness normalization so tonal differences can be compared at similar volume.
- The earlier candidate-5 runtime selection is superseded by the user-supplied 4A-GE loop. The Rally1-only gain multiplier is now `0.3`.

## Vehicle mix levels

- A186 engine gain was first raised from `0.72` to `2.16`, then raised to `6.48` and later reduced. Its independent multiplier is now normalized to `1.0`, matching Rally1.
- Measured surface balancing: grass roll/drift measured about `-22.4/-20.4 LUFS`, gravel roll/drift about `-23.2/-20.3 LUFS`. Runtime profiles were raised from near-inaudible values to grass `0.11/0.16` and gravel `0.13/0.18` (roll/drift), preserving drift above rolling without making every surface equally loud.

## Road and tire recordings

- Asphalt skid: `dist/audio/surface/asphalt-skid.wav`; “Car tire squeal skid loop” by audible-edge, obtained from OpenGameArt and referenced by the MIT-licensed GitHub racing projects `MichaelGombos/The-Art-Of-Drift` and `ryouze/vroom`; CC BY 3.0. Attribution: audible-edge / Tom Haigh. Runtime playback is softened through a dynamic low-pass filter and reduced gain.
- Surface routing is split into two independently controlled loops for every material: normal rolling/small steering, and handbrake drift. A handbrake cue is never reused as the normal rolling cue in the mixer.
- Gravel normal rolling: `dist/audio/surface/gravel-roll-selected-4.mp3`; audition candidate 4 “干砂滚动”, selected by the user. It is derived from the CC0 Freesound 251661 “Tires on Gravel Road 1” recording mirrored and credited by `yashimosh/border-run`.
- Gravel handbrake drift: `dist/audio/surface/gravel-drift-selected-5.mp3`; audition candidate 5 “赛段尖石”, selected by the user.
- Grass normal rolling: `dist/audio/surface/grass-roll-selected-2.mp3`; real-wheel audition v39 candidate 2 “柔软近轮”, selected by the user. It is processed from JW_Audio's real ATV-on-grass field recording [Freesound 858858](https://freesound.org/s/858858/), licensed CC BY 4.0. The processing reduces engine-heavy low frequencies while retaining tire/grass contact.
- Grass handbrake drift: `dist/audio/surface/grass-drift-selected-3.mp3`; real-wheel audition v39 candidate 3 “林地高速侧扫”, selected by the user. It is processed from CS279's real ATV woodland driving recording [Freesound 315967](https://freesound.org/s/315967/), licensed CC0. The selected excerpt emphasizes faster wheel/vegetation contact without adding synthesized noise.
- The superseded wheat-field/footstep-style grass candidates are no longer used by the game runtime. The v37 files are retained only in `.audio-import/grass-v37-backup/` for recovery.

## Horn

- File: `dist/audio/effects/horn.wav`
- Source: https://github.com/pdx-cs-sound/wavs (`car-horn.wav`), recorded by Bart Massey from a Nissan Leaf.
- License: CC0 1.0.

Files are bundled locally and the game does not stream audio at runtime. Playback-rate adjustment, gain envelopes, filtering and crossfading alter recorded audio but do not generate additional tones.
