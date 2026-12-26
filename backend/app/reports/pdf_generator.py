import io
from datetime import datetime, timezone
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from app.analytics.window import iso
from app.models import Incident, NormalizedLog, RawEvidence


def generate_incident_pdf(
    incident: Incident,
    correlated_logs: list[NormalizedLog],
    evidence_records: list[RawEvidence],
) -> bytes:
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer, pagesize=A4, title=f"LogEssential Incident #{incident.id}"
    )
    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "LSHeading",
        parent=styles["Heading1"],
        fontSize=18,
        textColor=colors.HexColor("#0f172a"),
        spaceAfter=10,
    )
    section_style = ParagraphStyle(
        "LSSection",
        parent=styles["Heading2"],
        fontSize=13,
        textColor=colors.HexColor("#1e293b"),
        spaceBefore=12,
        spaceAfter=6,
    )

    elements = [
        Paragraph("LogEssential — Security Incident Report", title_style),
        Paragraph(
            f"Generated UTC: {datetime.now(timezone.utc).strftime('%Y-%m-%d %H:%M:%S UTC')}",
            styles["Normal"],
        ),
        Spacer(1, 12),
        Paragraph(
            f"<b>Incident #{incident.id}:</b> {escape(incident.title)}",
            styles["Normal"],
        ),
        Spacer(1, 6),
    ]

    meta_table = Table(
        [
            [
                "Severity",
                incident.severity.upper(),
                "Risk Score",
                f"{incident.risk_score}/100",
            ],
            [
                "Status",
                incident.status.upper(),
                "Affected Account",
                incident.affected_account or "N/A",
            ],
            [
                "Source System",
                incident.source_system or "N/A",
                "Source IP",
                incident.src_ip or "N/A",
            ],
        ],
        colWidths=[95, 145, 95, 145],
    )
    meta_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#f1f5f9")),
                ("BACKGROUND", (2, 0), (2, -1), colors.HexColor("#f1f5f9")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("FONTNAME", (0, 0), (-1, -1), "Helvetica"),
                ("FONTSIZE", (0, 0), (-1, -1), 9),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    elements.append(meta_table)

    elements.append(
        Paragraph("Incident Story (Plain-English Assessment)", section_style)
    )
    elements.append(Paragraph(escape(incident.narrative), styles["Normal"]))

    elements.append(
        Paragraph("Recommended Investigation & Containment Steps", section_style)
    )
    for idx, step in enumerate(incident.recommended_steps or [], start=1):
        elements.append(Paragraph(f"{idx}. {escape(step)}", styles["Normal"]))

    elements.append(
        Paragraph("Correlated Event Timeline (OCSF Normalized)", section_style)
    )
    log_rows = [["Time (UTC)", "System", "Severity", "User / IP", "Message"]]
    for lg in correlated_logs[:25]:
        ts = (
            lg.event_time.strftime("%Y-%m-%d %H:%M:%S")
            if iso(lg.event_time)
            else "Undated"
        )
        actor_ip = f"{lg.actor_user or '-'} / {lg.src_ip or '-'}"
        msg = (lg.message[:68] + "...") if len(lg.message) > 71 else lg.message
        log_rows.append([ts, lg.source_system, lg.severity.upper(), actor_ip, msg])

    log_table = Table(log_rows, colWidths=[92, 80, 58, 95, 155])
    log_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
                ("FONTSIZE", (0, 0), (-1, -1), 7.5),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("PADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    elements.append(log_table)

    if evidence_records:
        elements.append(
            Paragraph(
                "Digital Evidence Vault — SHA-256 Chain of Custody", section_style
            )
        )
        ev_rows = [["Evidence ID", "Filename", "SHA-256 Digest", "Integrity"]]
        for ev in evidence_records[:10]:
            ev_rows.append(
                [
                    f"EV-{ev.id}",
                    ev.filename,
                    ev.sha256_hash[:32] + "...",
                    ev.integrity_status.upper(),
                ]
            )
        ev_table = Table(ev_rows, colWidths=[65, 135, 200, 80])
        ev_table.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
                    ("FONTSIZE", (0, 0), (-1, -1), 7.5),
                    ("PADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        elements.append(ev_table)

    doc.build(elements)
    return buffer.getvalue()
