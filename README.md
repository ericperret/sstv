<!--
  Name     : README.md
  Purpose  : Overview of the sstv repository (SSTV transmission and reception)
  Author   : Eric PERRET
  Date     : 2026-12-25
  Version  : 2.2
  License  : CC BY-NC 4.0
-->

# 📻 SSTV — the room is no longer an excuse

🇫🇷 [Version française : LISEZMOI.md](LISEZMOI.md)

> **Unless I am mistaken, the first analogue SSTV decoder that measures the room and corrects its echo live.**
> In a web page. On a phone. Without a single library.

Slow Scan Television has been sending pictures through sound for more than half a century. All that time, custom has been adamant: echo blurs the picture, use a cable.

We chose to listen to the room instead.

▶️ **[Transmit](https://ericperret.github.io/sstv/sstv_tx_multimode_v4.html#tx)** · ▶️ **[Receive](https://ericperret.github.io/sstv/sstv_tx_multimode_v4.html#rx)**

---

## Proof by adversity

![Picture received by the microphone of a phone lying flat, echo corrected automatically](photo_rx.png)

*Real reception: a phone lying flat, the echo of the room, and nobody touching anything. No cable was harmed in the making of this picture.*

## The principle, for mere mortals

1. **The transmitter introduces itself.** It plays 5 s of a white noise the receiver knows by heart, once before the picture, once after.
2. **The receiver examines the room.** It compares what it hears with what was sent and derives the room response: reverberation, share of direct sound, clock error.
3. **The room vanishes.** A 330 ms filter brings the echoes back in phase with the direct sound, then runs live on the whole picture.
4. **The second noise has the last word.** In Robot36 it closes the picture, which is processed again with both measurements, sliding from one to the other from top to bottom, because hands shake and rooms change. The better version stays. Nothing to touch.
5. **Nothing is thrown away.** We listen, we process. We do not filter upstream to make life easier downstream.

Between the two noises, the VIS code and the picture remain strictly standard.

## And if nobody measured the room?

The **🧠 Find the room** button derives it, after STOP, from the picture itself: no measurement signal, a computation spread over every processor core, a picture that improves at each step. Robot36 only, modesty having some rights after all.

## A few figures, since one must

| Trial | Result |
|---|---|
| Real capture, phone held in a trembling hand, closing noise | Sync signal-to-noise ratio raised from 6 to 11 dB |
| The same, reception started in mid-picture | Received part corrected and put back in its place |
| "Find the room" on two real captures, no measurement signal | 113 and 220 sync pulses out of 240, in about 6 s on 2 cores |
| Gestures needed during reception | 0 |

## Transmission (TX)

![TX tab, version 8.6](screenshot_sstv_tx.png)

| Feature | Description |
|---|---|
| Modes | Robot36, Robot72, Martin M1 / M2, Scottie S1 / S2, PD90, PD120, PD160, PD180, PD240 |
| Sequence | 1,900 Hz 1 s, white noise 5 s, VIS, picture, white noise 5 s |
| Options | None: the right one is already chosen |
| Accuracy | Sample-accurate timing (Robot36 line = 150.000 ms) |
| Output | "Transmit": straight to the loudspeaker; or PCM 16-bit mono 44.1 kHz WAV |

## Reception (RX)

![RX tab, version 8.6: simulated echo, measured then corrected, received pictures as thumbnails](screenshot_sstv_rx.png)

| Feature | Description |
|---|---|
| Microphone | START, and reception begins; automatic gain on, browser echo cancellation and noise suppression off |
| WAV as microphone | A recording replayed through the same chain, in real time or eight times faster |
| Modes | Recognised by the VIS code, otherwise by the sync pulses; family can be forced, never has to be; B&W variant of every mode |
| Synchronisation | Predictive line clock: a drowned sync does not break the picture, an audio gap is realigned |
| Room sheet | Echogram, RT60 reverberation time, direct / reverberant ratio, clock error in ppm |
| Received pictures | Stored as thumbnails as they arrive, in every mode, kept 24 h in the browser |
| Output | "Save PNG" for those that deserve it; WAV recording of the microphone |

## Our illustrious predecessors

Using a known signal to correct the channel is an old and respectable idea: modems, GSM and analogue television, with its [ghost-canceling reference](https://en.wikipedia.org/wiki/Ghost-canceling_reference), have long relied on it. Someone still had to introduce it to SSTV. Done.

Did we miss prior art? [Open an issue](https://github.com/ericperret/sstv/issues): we enjoy competition.

## Versions

All files are at the root of the repository; each approved version is tagged (`tx-4.2`, `rx-1.8`, `diag-2.0`…). The former decoder address redirects to the single page.

## Amateur radio

SSTV is used by radio amateurs to send images over HF / VHF. These tools let you experiment without a transmitter, through an audio cable or acoustic coupling; transmitting on amateur bands still requires a licence.

## License

**Free for non-commercial use** — [CC BY-NC 4.0](https://creativecommons.org/licenses/by-nc/4.0/), with mandatory credit of the source and the author:

> sstv — Eric PERRET — https://github.com/ericperret/sstv

Any commercial use is forbidden without the author's written permission, requested by e-mail: **eperret@azs.fr**.
Full terms (French / English): [LICENSE](LICENSE).

## Author

**Eric PERRET** — [GitHub](https://github.com/ericperret)
