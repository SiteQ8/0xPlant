# Changelog

## Unreleased

- The front page of the site is the plant itself: stop a pump or falsify a reading, and see which rule catches it and after how many seconds. The console demo moved from the root of the site to `/console.html`.
- A new look for the console and the operator screen, in graphite and blue, with orange and red kept for what is wrong. The console no longer asks Google for its fonts, and its Content Security Policy no longer allows it.
- On the operator screen the three sections stand side by side again, the gauges draw the right arc above half scale, and the charts are drawn at the size of the screen.
- In the console an event says why it was refused under its title, the table of functions by source has the whole width, and on a phone each row of a table is a block with its own labels, so nothing is cut.
- Experiments: every scenario starts from a healthy plant, and the two process faults wait until water flows. The two blackout scenarios used to overlap, which made OXP-007 look faster than it is, and with `--runs` above 1 the scenarios for OXP-009, OXP-017 and OXP-019 repeated something the lab already knew. A new campaign with three runs of each scenario is in `research/results`.
- The references of the detection rules follow ATT&CK for ICS version 20, NIST SP 800-82 Rev. 3 and IEC 62443-2-1:2024, and the ones that named the wrong clause are corrected.
- The gas sensor of the chlorine room reads about 0.02 ppm when nothing leaks. It used to read 0.2, too much for a room with no leak.
- A page about the lab with a film of it at work, a chart of a tank whose reading is frozen and the measured detection times on one axis, and a note on the first visit and a short tour of the site, in Arabic and English.
- The plant overview in the console no longer calls a section normal while its physics rule is broken. It says "Physics disagree".

## 2.2.0, control system, console widgets and a live browser demo

- HMI backend: ISA-18.2 style alarm manager (active/unacknowledged, acknowledge, history), 1 s historian with a trends screen, operator and supervisor sessions with role-checked writes
- Plant sequence on the treatment PLC (stopped, wait upstream, filling, running, stopping, held) with supervisor start/stop and reset commands; PLC logic now acts on the measured transmitter values, so a spoofed or frozen sensor drives the control system as it would on a real PLC
- Console dashboard rebuilt as a widget grid: plant overview driven by the integrity polls, security posture score, alert timeline, zone health, invariant and sensor health widgets, function-code heatmap
- Browser port of the plant physics and PLC programs (`plant/plantsim.js`, parity-tested against the Python programs) with an in-browser HMI backend and an in-browser integrity monitor: the GitHub Pages demo runs a real control system and detects injected faults live
- Research controls on both demo pages (sensor freeze, actuator failure, sensor spoofing, link loss, blackout, configuration tampering, operator setpoint changes)

## 2.1.0, research testbed

- Fault injection API on every soft PLC (sensor stuck/offset/noise, actuator failure, link loss, blackout, identity change)
- Physics-based invariants with a safe expression language (OXP-018): mass balances and actuator/flow consistency
- Behavioural baselining of conduit traffic (OXP-017) and a labelled JSONL traffic recorder
- IoT layer: dependency-free MQTT 3.1.1 broker and client, virtual condition-monitoring sensor fleet, MQTT monitor (OXP-019/020)
- Console: Prometheus `/metrics`, CSV exports, invariant status on the process page
- Reproducible experiment harness (`research/run_experiments.py`) measuring detection latency per rule
- Research documentation: architecture, threat model, methodology, dataset schema; CITATION.cff

## 2.0.1, interactive UI and review fixes

- Redesigned console (charts, topology map, drawers, search/sort, dark mode) and animated HMI
- Fixes from an independent code review across store, policy, conduit, auth, console and plant logic
- Live demo website built from the real UI with captured data

## 2.0.0, real plant and security tool

- Simulated water treatment plant with three Modbus/TCP soft PLCs, HMI and EWS tool
- 0xPlant conduits, discovery, integrity monitor, console, alerting, change tracking, audit, syslog/webhook outputs
- Docker Compose lab with Purdue-segmented networks, local runner, test-suite, CI

## 1.0.0

- Static UI demo of the management platform concept
