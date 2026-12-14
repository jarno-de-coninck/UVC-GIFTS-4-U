# Use Case Specification: <Use case name>

<!--
How to use this template:
- Copy this file to products/use-cases/<use-case-name>.md and fill in every row.
- Refer to requirement IDs from products/requirements.md (e.g. CT-FR004, WH-NFR002) wherever a step or rule comes from a requirement.
- Number the Basic Path steps; Alternative and Exception paths refer to the step where they branch off and say where they continue (back to step X / continue at step X / end).
- Remove this comment when you are done.
-->

| | |
|---|---|
| **Use Case Specification** | **UC-XX** |
| **Use Case Name** | <Use case name, same as in the use case diagram> |
| **Organisation / Service** | <Control Tower / Webshop / Warehouse / DHL / PRINTZ / Hong Kong Novelty Goods> |
| **Actor(s)** | <Primary actor>; <secondary actor(s), e.g. another service via the message broker> |
| **Summary Description** | <2–4 sentences: what the actor wants to achieve, what the system does and what the result is.> Requirements: <XX-FR001, XX-FR002>. |
| **Priority** | <Must / Should / Could / Won't> |
| **Status** | <Draft / In review / Approved for implementation> |
| **Pre-Condition** | 1. <What must be true before the use case can start (XX-FRxxx).><br>2. <…> |
| **Post-Condition(s)** | 1. <What is true after the basic path has completed successfully.><br>2. <Events that have been published, e.g. *restock dispatched*.> |
| **Basic Path** | 1. The <actor> <action>.<br>2. The system <response> (XX-FRxxx).<br>3. The <actor> <action>.<br>4. The system checks <…> according to the business rules (XX-FRxxx).<br>5. The system <stores / publishes event …>.<br>6. The system shows <confirmation / result>. |
| **Alternative Paths** | **A1 (step X) <Short name>:** <what happens differently>. Continue at step Y.<br>**A2 (step X) <Short name>:** <…>. |
| **Exception Paths** | **E1 (step X) <Short name>:** <what goes wrong and how the system handles it, in plain language for the user> (XX-FRxxx). Back to step Y.<br>**E2 (step X) <Short name>:** <…>. End. |
| **Business Rules** | 1. <Rule, e.g. B2B orders are always handled first> (XX-FRxxx).<br>2. <Rule, e.g. allowed values, limits, units>.<br>3. <…> |
| **Non-Functional Requirements** | <XX-NFRxxx>: <short description of how it applies to this use case>.<br><XX-NFRxxx>: <…> |
