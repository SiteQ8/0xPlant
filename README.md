<!-- logo -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/about/logo-dark.svg">
    <img src="docs/about/logo.svg" height="84" alt="0xPlant">
  </picture>
</p>
<!-- /logo -->

# 0xPlant

**[0xplant.3li.info](https://0xplant.3li.info/)**

0xPlant is a lab for practising the security of industrial systems. It has two halves that run against each other.

- **The plant**, 0xPlant Water Works, is a water treatment works with three soft PLCs, a model of its physics, safety interlocks, an operator screen and an engineering tool. The plant is simulated. The Modbus/TCP it speaks is real, so any Modbus client can talk to it.
- **The security tool** guards it. Conduits in the sense of IEC 62443 inspect every Modbus request on its way to a PLC, a read-only monitor watches the process values and the settings, and a console holds the assets, alerts, change records and audit log.

![The console: the state of the plant, open alerts and what the conduits blocked](docs/screenshots/console-dashboard.png)

On [the site](https://0xplant.3li.info/) you can break the plant in your browser and see which rule catches it. The [console](https://0xplant.3li.info/console.html) and the [operator screen](https://0xplant.3li.info/hmi.html) are there to walk through as well.

The assets, events and alerts on the site and in the pictures are samples captured from a lab run, and the process values come from the simulated plant running in your browser. Every brand, domain and organisation in them is made up.

```
 Level 3  ─────────────────────────────────────────────────────────────────────
           EWS-001 (engineering tool)          0xPlant console  http://:8000
                     │ Modbus/TCP                  │ read-only polls
 Level 2  ───────────┼─────────────────────────────┼────────────────────────────
           HMI-001 (operator screen) http://:8080  │
                     │ Modbus/TCP                  │
             ┌───────┴──────────┬──────────────────┴───┬──────────────────┐
             │ CONDUIT-001      │ CONDUIT-002          │ CONDUIT-003      │   default deny, with the
             │ policy           │ policy               │ policy           │   function codes and write
             └───────┬──────────┴───────────┬──────────┴────────┬─────────┘   ranges of each source
 Level 1  ───────────┼──────────────────────┼───────────────────┼─────────────
              PLC-001 intake ◄──────► PLC-002 treatment ◄──────► PLC-003 distribution
              river pump, tank         filter, chlorine dosing    clearwell, two pumps
```

## Run it

### With Docker

```bash
git clone https://github.com/SiteQ8/0xPlant.git && cd 0xPlant
export OXPLANT_SENSOR_TOKEN=$(openssl rand -hex 24)     # shared secret between sensors and console
docker compose up --build
```

| Part | Address | Accounts |
|---|---|---|
| Console | http://localhost:8000 | `admin`, `engineer`, `soc` and `operator`, all with `Plant@2025` |
| Operator screen | http://localhost:8080 | `operator` with `Operator@2025`, `supervisor` with `Supervisor@2025` |

Docker Compose creates three networks after the Purdue model. `l1_control` (10.10.1.0/24) is `internal`, so the PLCs can be reached only through the sensor containers that run the conduits.

### Without Docker

```bash
pip install -r requirements.txt
python scripts/run_local.py
```

This starts the three PLCs, the sensor with its three conduits, the console and the operator screen as child processes, on `127.0.x.y` addresses that follow the Docker layout. `Ctrl-C` stops them. Linux answers on the whole `127.0.0.0/8` range. On macOS add the aliases first (`sudo ifconfig lo0 alias 127.0.1.10` and so on for the addresses in `config/*.local.yaml`), or use Docker.

### Change the passwords

```bash
python -m oxplant hash-password      # paste the hash into config/oxplant.*.yaml under console.users
```

## The plant

Each PLC runs a scan of 250 ms over its own section of the physics, publishes process values to Modbus tables, and reads what it needs from its neighbours over Modbus. Simulated time runs 60 times faster than real time (`time_scale` in `config/plant.*.yaml`), so tanks fill and the demand curve moves within minutes.

| PLC | Section | Control | Interlocks |
|---|---|---|---|
| **PLC-001** intake | River pump P-101, valve MOV-101, tank T-101 | Level control between a start and a stop setpoint, turbidity monitoring | LAHH: a very high tank level stops the pump, latched |
| **PLC-002** treatment | Transfer pump P-202, sand filter F-201, chlorine pump P-201, contact tank T-201 | PI control of the chlorine residual, filter backwash on differential pressure | AAHH: very high chlorine stops the dosing, latched |
| **PLC-003** distribution | Clearwell T-301, pumps P-301 and P-302, network pressure PT-301 | Pressure control with a lead and a lag pump against a daily demand curve | LALL: a very low clearwell, and PAHH: a very high pressure, stop the pumps |

An MQTT broker on Level 2 serves a fleet of vibration, temperature, ambient and gas sensors that follow the state of the pumps. Its traffic is in clear text, as it often is on plant floors.

The PLC logic acts on the transmitter values it published on the previous scan. A frozen or spoofed sensor therefore misleads the controller, as it would on a real PLC.

### Register map

All three PLCs use the same layout, with Modbus addresses that start at zero. `python -m plant tags` prints the full map.

| Table | Range | Content | Who may write |
|---|---|---|---|
| Input registers (FC 04) | 0 to 63 | Process values: levels, flows, chlorine, pressure | Nobody |
| Holding registers | 0 to 9 | Status words: mode, scan counter, interlock and alarm words, uptime, simulated clock, remote link | Nobody, the PLC rejects writes here |
| Holding registers | 100 to 119 | Operator setpoints | HMI and EWS |
| Holding registers | 200 to 219 | Engineering settings: interlock limits, alarm limits, controller tuning | EWS only |
| Coils | 0 to 7 | Operator commands: automatic or manual, start, stop, backwash | HMI and EWS |
| Coils | 16 to 23 | Engineering commands: alarm reset | EWS only |
| Discrete inputs | 0 to 15 | Running, alarm and interlock bits | Nobody |

The PLC enforces engineering limits itself: a setpoint outside them is clamped and written back, so the operator always sees the value in effect. Read Device Identification (FC 43/14) returns the vendor, model, firmware revision and application name.

### Operator screen

![The operator screen with the pumps, tanks and gauges of the three controllers](docs/screenshots/hmi.png)

`python -m plant hmi` polls the PLCs through the conduits. It keeps an alarm list in the style of ISA-18.2 (active, acknowledged, cleared, with history), 30 minutes of trends, and accounts with roles: operators change setpoints and modes, supervisors also start and stop the plant sequence and reset interlocks, viewers only watch. Every write is checked by role in the HMI, then by the conduit, then by the access level in the PLC. When a conduit refuses a write, the operator sees the Modbus exception it returned.

### Engineering tool

`python -m plant ews` reads, writes and identifies tags by name:

```bash
python -m plant -c config/plant.local.yaml ews --plc PLC-002 identify
python -m plant -c config/plant.local.yaml ews --plc PLC-002 read AT-201 CL2_SP AAHH_LIMIT
python -m plant -c config/plant.local.yaml ews --plc PLC-002 write AAHH_LIMIT=3.5
# Docker: docker compose exec ews python -m plant -c config/plant.docker.yaml ews --plc PLC-002 write AAHH_LIMIT=3.5
```

## The security tool

### Conduits

A conduit is a Modbus/TCP gateway between the supervisory network and one PLC. It decodes every frame and checks it against the policy for its source address before it forwards it.

- A host that is not in the policy gets a Modbus exception, and a critical alert is raised (OXP-003).
- Each source has a list of what it may do: `read`, `write`, `identification`, or single function codes (OXP-001).
- The HMI may write setpoints (`holding 100-119`, `coils 0-7`) and nothing in the engineering region. A write outside its ranges is refused with *Illegal Data Address* (OXP-002).
- Each source has a request budget, and what exceeds it is answered with *Device Busy* (OXP-004).
- A frame that does not decode as Modbus/TCP drops the connection (OXP-011).
- A PLC that does not answer is reported (OXP-016), and the client receives *Gateway Target Failed*.

```yaml
conduits:
  - id: CONDUIT-002
    asset: PLC-002
    listen:   {host: 10.10.3.11, port: 502}
    upstream: {host: 10.10.1.11, port: 502}
    default: deny
    max_rps: 60
    rules:
      - {asset: HMI-001,     allow: [read], writes: {holding: ["100-119"], coils: ["0-7"]}}
      - {asset: EWS-001,     allow: [read, write, identification]}
      - {asset: OXP-CONSOLE, allow: [read, identification]}
```

![The topology page: three levels, and who talks to whom through which conduit](docs/screenshots/console-topology.png)

### Asset discovery

Sensors scan their Level 1 segment, and the console scans Levels 2 and 3, for industrial services (Modbus, S7comm, OPC UA, EtherNet/IP, DNP3, MQTT, BACnet, IEC 104) and older ones (Telnet, FTP, HTTP, SMB). Modbus devices are identified with FC 43/14. A host that is not in the approved list raises OXP-009 and stays *unapproved* until an engineer approves it, a clear text service raises OXP-010, and an asset that stops answering raises OXP-007.

### Process integrity

The console polls every PLC through its conduit and never writes to it.

- Process values have a safe range (OXP-005), with three readings in a row before an alert.
- Engineering settings have a reference value. A setting that differs from it opens a change record that waits for review (OXP-006), and approving the change makes the new value the reference.
- Changes of operator setpoints are logged (OXP-013), and so are interlock trips (OXP-012).
- A PLC that reports another vendor, model, firmware or application name is critical (OXP-008).
- The values must agree with the physics of the plant, such as the level of a tank with what flows in and out of it (OXP-018). This catches a frozen or false reading that is still inside its safe range.

![The chlorine pump stopped, and the process page marks the residual as low](docs/screenshots/console-fault.png)

### Console

- Accounts have PBKDF2 password hashes, HttpOnly and SameSite session cookies, a lock after five wrong passwords (OXP-014), CSRF protection, a strict Content Security Policy and optional TLS (`console.tls`).
- The roles are `admin` (everything), `engineer` (approves changes and assets), `soc` (acknowledges and resolves alerts) and `viewer` (reads only).
- Repeated events update one alert, and an alert closes by itself when its condition clears.
- The audit log records sign-ins, locks, denied actions, alert handling and approvals.
- Events at or above a chosen severity go out as CEF over UDP syslog and as JSON webhooks.
- Everything the pages show is available as JSON under `/api/`, as CSV under `/api/export/<kind>.csv`, and as Prometheus metrics under `/metrics`. Sensors report to `/api/ingest` with a bearer token.

### Command line

```bash
python -m oxplant -c config/oxplant.local.yaml policy-check   # validate the configuration, print the policies
python -m oxplant scan 10.10.1.0/24 --ports 502,102,4840      # one discovery scan
python -m oxplant -c config/oxplant.docker.yaml console
python -m oxplant -c config/oxplant.docker.yaml sensor --name SENSOR-001
```

## Detection rules

| Rule | Title | Severity | Reference |
|---|---|---|---|
| OXP-001 | Unauthorised protocol function | critical | IEC 62443-3-3 SR 5.2, ATT&CK ICS T1692.001 |
| OXP-002 | Write outside permitted range | critical | IEC 62443-3-3 SR 2.1, ATT&CK ICS T0836 |
| OXP-003 | Unknown source on conduit | critical | IEC 62443-3-3 SR 1.2, NIST SP 800-82 section 6.2.1 |
| OXP-004 | Request rate anomaly | warning | ATT&CK ICS T0814 |
| OXP-005 | Process value outside safe envelope | critical | IEC 61511 |
| OXP-006 | Configuration drift from golden baseline | warning | IEC 62443-2-1:2024 CM 1.3, NERC CIP-010 R2 |
| OXP-007 | Asset offline | warning | IEC 62443-3-3 SR 7.1 |
| OXP-008 | Device identity changed | critical | NERC CIP-010 R1, ATT&CK ICS T1693.001 |
| OXP-009 | Rogue device discovered | critical | IEC 62443-2-1:2024 CM 1.1, NIST SP 800-82 section 6.1.1 |
| OXP-010 | Insecure service exposed | warning | IEC 62443-3-3 SR 4.1 |
| OXP-011 | Malformed protocol frame | warning | ATT&CK ICS T0814 |
| OXP-012 | Safety interlock tripped | critical | IEC 61511 |
| OXP-013 | Operator setpoint change | info | IEC 62443-2-1:2024 CM 1.4 |
| OXP-014 | Console authentication failure | warning | IEC 62443-3-3 SR 1.11 |
| OXP-015 | New conversation observed | info | NIST SP 800-82 section 6.3.1 |
| OXP-016 | Upstream device unreachable | warning | IEC 62443-3-3 SR 7.1 |
| OXP-017 | Behavioural anomaly on conduit | warning | NIST SP 800-82 section 6.3.1, ATT&CK ICS T0861 |
| OXP-018 | Process invariant violated | critical | IEC 61511, ATT&CK ICS T0832 and T1692.002 |
| OXP-019 | Unexpected MQTT publisher or topic | warning | IEC 62443-3-3 SR 1.2 |
| OXP-020 | IoT telemetry anomaly | warning | IEC 62443-3-3 SR 3.5 |

The technique numbers are those of ATT&CK for ICS version 20, and the sections those of NIST SP 800-82 Rev. 3.

## Exercises

1. **A change with approval.** From the EWS run `ews --plc PLC-002 write AAHH_LIMIT=3.5`. The console shows OXP-006 and an *unreviewed* change record. Approve it with a ticket number: the value becomes the reference and the alert closes.
2. **Write ranges.** The HMI refuses to edit engineering limits. Write to holding register 200 directly from the HMI address, and the conduit answers *Illegal Data Address* (OXP-002).
3. **An unlisted host.** Connect any Modbus client from an address that is not in the policy (locally, bind to `127.0.3.77`). Every request is refused, and OXP-003 is raised once for that source.
4. **The process.** Lower the chlorine setpoint on the HMI until the residual falls below 0.3 mg/L. OXP-005 comes after three readings in a row, and closes when the residual recovers.
5. **Availability.** Stop a PLC container. The conduit reports OXP-016 and the console OXP-007. Both close when it returns.
6. **The console itself.** Five wrong passwords lock the account and raise OXP-014, a viewer cannot acknowledge alerts, and a POST without the `X-Requested-With` header is refused.

## Research

`research/run_experiments.py` starts the lab, runs 13 scenarios and measures how long each rule takes to fire:

```bash
python research/run_experiments.py --list          # the scenarios
python research/run_experiments.py --runs 3        # every scenario three times, results in research/results/
```

The [campaign of 22 December 2026](research/results/sample-20261222T151650Z.md) ran every scenario three times and detected all 39, with no false alert in the quiet period. Refused requests were reported within milliseconds. A stopped chlorine pump took 23 to 26 seconds, because the rule waits for the residual to fall. An unknown device took between 4 and 35 seconds, because the network is scanned once a minute.

- **Fault injection.** Each PLC takes faults over HTTP on its `sim_port`: stuck, offset or noisy sensors, failed actuators, lost links, blackouts and changed identities. For example `curl -X POST 127.0.0.1:9001/fault -d '{"type":"sensor_stuck","tag":"LT-101","duration_s":60}'`.
- **Invariants.** `integrity.targets[].invariants` holds the physical rules in a small expression language that cannot run code (`oxplant/invariants.py`).
- **Baselines.** Conduits learn the usual requests of each source, then report what differs (OXP-017). The MQTT monitor does the same for topics, publishers and payloads (OXP-019 and OXP-020).
- **Traffic records.** With `sensors[].record` set, every request is written as a line of JSON with the decision of the policy ([fields](docs/research/dataset.md)).
- **In the browser.** `plant/plantsim.js` is a port of the PLC programs and the physics, tested against the Python ones in `tests/test_browser_plant.py`. The site runs on it, without a network or conduits, so take measurements from the lab and not from the site.

More in the notes on [architecture](docs/research/architecture.md), the [threat model](docs/research/threat-model.md) and the [method](docs/research/methodology.md). [CITATION.cff](CITATION.cff) has the reference to cite.

## Files

```
modbuslite/   Modbus/TCP codec, server and client, shared by the plant and the tool
plant/        PLC programs and physics, soft PLC, HMI, EWS tool, fault injection, MQTT broker, sensor fleet
oxplant/      policy, conduit, baseline, discovery, integrity, invariants, MQTT monitor, store, console, outputs, accounts
research/     the experiments and their results
config/       plant.*.yaml for the plant, oxplant.*.yaml for the tool, each in a local and a Docker version
scripts/      run_local.py starts the lab, build_site.py builds the two demo pages in docs/
tests/        the tests
docs/         the site and the research notes
```

`${ENV_VAR}` in the 0xPlant configuration is read from the environment, which is how the sensor token gets in.

```bash
pip install -r requirements-dev.txt
pytest
```

Some tests need Node (the browser plant) or `pymodbus` (interoperability), and are skipped without them.

## Limits

- The plant is a simulation. Do not base a decision in a real plant on how it behaves.
- A fault in a section that stands still changes no value, so it is not detected until the water flows again.
- The conduits understand Modbus/TCP only. Other industrial protocols are recognised by their ports, and what they carry is not inspected.
- No field bus is modelled, so attacks from Level 0 or on PLC firmware are out of reach.
- It is meant for learning and research. Do not put it in front of real controllers, and scan a network only with the permission of its owner.

<!-- about -->
## The author and the book

<a href="https://cyberingulf.3li.info/"><img src="docs/about/books-en.webp" width="360" align="right" alt="The two books standing side by side, the English textbook in front and the Arabic reference behind it"></a>

0xPlant is by [Ali AlEnezi](https://3li.info), a senior security architect in Kuwait who leads security architecture at one of the largest financial institutions in the country and chairs cybersecurity risk committees in the financial sector in Kuwait and the Arabian Gulf.

Its information is used to update his textbook, [Cybersecurity in the Gulf](https://cyberingulf.3li.info/). Detection times are measured in the lab again whenever a rule changes, so a figure that goes into the book always carries its date. It adds:

- The changed chemical dose from the case study, carried out on a running plant so the reader sees when it is caught (chapter 14, Critical Infrastructure and Operational Technology)
- A written policy for the conduit in front of each controller: who may read, who may write and to which registers (chapter 14, Critical Infrastructure and Operational Technology)
- Measured detection times for thirteen cases, from a fraction of a second for a refused request to 35 seconds for an unknown device on the control network (chapter 19, Security Operations, Threat Intelligence and Incident Response)

The [About page](https://0xplant.3li.info/about/en/) shows where each of these lands in the book.

<br clear="both">

<div dir="rtl">

## عن الأداة والكتاب

<a href="https://gulfcyber.3li.info/"><img src="docs/about/books-ar.webp" width="360" align="left" alt="الكتابان واقفان جنبا إلى جنب، المرجع العربي في الأمام والكتاب الإنجليزي خلفه"></a>

محطة مياه افتراضية بوحدات تحكمها وشاشة مشغلها، تحرسها أداة تفصل شبكتها وتراقب قيمها، ويتدرب عليها من يحمي الأنظمة الصناعية.

الأداة من إعداد [علي العنزي](https://3li.info)، وهو مهندس وقيادي في أمن المعلومات يقود هندسة الأمن في إحدى كبرى المؤسسات المالية في الكويت، ويرأس لجانا لمخاطر الأمن السيبراني في القطاع المالي في الكويت والخليج العربي.

تستخدم معلومات الأداة في تحديث كتابه [«المرجع الخليجي الشامل في الأمن السيبراني»](https://gulfcyber.3li.info/).

تقاس أزمنة الكشف في المختبر من جديد كلما تغيرت قاعدة من قواعده، فلا يدخل الكتاب منها إلا رقم مؤرخ.

- تمرين تغيير جرعة المادة الكيميائية، يجريه القارئ على محطة تعمل أمامه فيرى متى تكشفه الأداة (الفصل 12، أمن الأنظمة الصناعية وإنترنت الأشياء)
- سياسة مكتوبة للقناة التي تسبق كل وحدة تحكم، تحدد من يقرأ ومن يكتب وفي أي سجلات (الفصل 12، أمن الأنظمة الصناعية وإنترنت الأشياء)
- أزمنة كشف مقيسة لثلاث عشرة حالة، من جزء من الثانية لطلب مرفوض إلى 35 ثانية لجهاز مجهول في شبكة التحكم (الفصل 14، مراقبة الأمن والعمليات الأمنية)

في [صفحة عن الأداة](https://0xplant.3li.info/about/) موضع كل إضافة من فصول الكتاب.

<br clear="both">

</div>
<!-- /about -->

## Licence

MIT, see [LICENSE](LICENSE).
