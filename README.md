# ColdChain Guard

> **Demo only.** Fictional drugs, fictional SOPs, and fictional data. This is hackathon decision support, not medical, pharmaceutical, or regulatory guidance. Do not use it to disposition real product.

Pharmaceutical cold-chain temperature excursion decision support for Jira. When a temperature excursion **Incident** is created in **Cold Chain Incidents** (`CCI`), ColdChain Guard automatically reads the structured fields, fetches and parses the drug's stability table from Confluence, evaluates the excursion deterministically, and posts an auditable decision comment (**RELEASE**, **PRIORITY_DELIVERY**, or **QUARANTINE**) with the matched rule, inputs, timestamp, and Source SOP link.

## How It Works

```mermaid
flowchart LR
    ALERT["Temperature Excursion Alert"] --> JIRA[("Jira Incident (CCI-n)<br/>Drug Name, Peak Temp,<br/>Duration(min), Shipment ID")]
    TRIG["Forge Trigger<br/>(issue created / updated)"]
    GID["getIncidentDetails"]
    GST["getStabilityTable<br/>(parseStabilityTable.js)"]
    EVAL["evaluateExcursion<br/>(pure deterministic function)"]
    SOP[("Confluence SOP Page<br/>ID 5177345, Version 3")]
    COMMENT["Jira Audit Comment<br/>Decision, Matched Rule,<br/>Source SOP Link, Inputs, Timestamp"]

    JIRA --> TRIG
    TRIG --> GID --> GST --> EVAL --> COMMENT
    SOP --> GST
    COMMENT --> JIRA