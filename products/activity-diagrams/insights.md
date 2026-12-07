# Activity Diagram: Insights

Activity diagram for the Control Tower (`control-tower-service`). It shows how the GIFTS-4-U Employee views the KPI overview for a chosen period.

![Insights Activity Diagram](../images/activity-diagram-insights.png)

## Flow

1. The employee opens the KPI overview and chooses a period.
2. The Control Tower calculates the KPIs for that period: the percentage of orders delivered on time, the number of open exceptions and the average lead time (`CT-FR026`).
3. **Under threshold?** If a KPI is under its threshold, its card is highlighted in orange or red (`CT-FR027`).
4. The Control Tower shows the KPI cards and the employee reviews them.

## Key Choices

- **Calculated, not stored:** the KPIs are calculated from the order timeline (`ORDER_EVENT`) and `ORDER_EXCEPTION` for the chosen period, so they always match the latest events.
- **Choose a period:** because the event history is kept for 12 months (`CT-FR033`), the employee can compare a busy period like Christmas with a normal one.
- **Highlight only what needs attention:** only cards under the threshold get a colour, so problems stand out right away. The card also shows a label next to the colour, so it does not rely on colour alone (`CT-NFR008`).
