# File and packet formats

## Sensor packet (Bluetooth notifications and USB serial)

20-byte packets, little endian:

| Bytes | Content |
|---|---|
| 0–1 | `0x55 0x61` (motion data) |
| 2–7 | acceleration X, Y, Z: int16, × 16 / 32768 → g |
| 8–13 | angular velocity X, Y, Z: int16, × 2000 / 32768 → °/s |
| 14–19 | angle X, Y, Z: int16, × 180 / 32768 → ° (WitMotion's own fusion, not used by the analysis) |

Packets starting `0x55 0x71` (register replies) are skipped. Bytes that do not start a packet are
skipped one at a time until the parser resynchronises (`ingest` in ui.js, `parseWplay` in core.js).

Bluetooth (Web Bluetooth): device filter `namePrefix: 'WT'`, service
`0000ffe5-0000-1000-8000-00805f9a34fb`, notify characteristic `0000ffe4-0000-1000-8000-00805f9a34fb`.
The sensor accepts one connection at a time: close the WitMotion app first.
USB dongle (Web Serial): 115200 baud, same packets.

## Phone app `.txt` export

Tab separated, one row per sample, header line:

```
time	DeviceName	AccX(g)	AccY(g)	AccZ(g)	AsX(°/s)	AsY(°/s)	AsZ(°/s)	AngleX(°)	AngleY(°)	AngleZ(°)	…
2026-11-14T12:00:00.047	WT901BLE67(EB:86:55:23:FD:5E)	0.1736	0.3368	0.9254	0.000	…
```

- The timestamp belongs to the Bluetooth burst, so several consecutive rows share it (typically
  10 at 200 Hz, 50 ms apart). `core.buildTimeline` rebuilds the even time axis.
- Header names are matched by content (`Acc`, `As`/`Gyro`, `Angle`, units in brackets). Extra
  columns (magnetometer, temperature, quaternion) are kept as further groups if present.
- Several devices in one file are separated by `DeviceName`.
- Files written by the page use the same format (DeviceName as connected), so they open in the
  WitMotion tools and in the page alike.

## Phone app `.wplay`

A text header line ending `\r\n`, e.g. `ADDR:EB:86:55:23:FD:5E…VersionNumber:10080.1.22`, then
`$\r\n`, then blocks:

```
'$' (0x24) | int64 LE arrival time (ms since epoch) | 1 type byte | uint32 LE length | payload | '$\r\n'
```

The payload holds 20-byte packets as above. Each block is one Bluetooth arrival (`batches` with
`ms` and sample count `n`). The device name is taken from the file name pattern
`NAME_AA_BB_CC_DD_EE_FF_.wplay` → `NAME(AA:BB:CC:DD:EE:FF)`.

## Recording names from the page

- A typed name is used exactly as the file name (unsafe characters → `-`); `.txt` added.
- Without a name: `WitMotion_YYYY-MM-DD_HH-MM-SS.txt`.
- In a chosen folder, an existing name gets ` (2)`, ` (3)`… appended.
