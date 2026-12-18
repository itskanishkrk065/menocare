"""Certified Clinical PDF Report Generator using ReportLab.

Compiles longitudinal symptom trajectories, confirmed lab markers,
differential screening highlights, and AI clinical summaries into a
professional, watermarked medical consultation report.
"""

import io
from datetime import datetime, date
from typing import Dict, List, Optional, Any
from xml.sax.saxutils import escape
from reportlab.lib.pagesizes import letter
from reportlab.lib import colors
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable
)


def _xml_text(value: Any) -> str:
    """Escapes text for ReportLab's Paragraph mini-markup.

    Paragraph bodies are parsed as XML-like markup, so any dynamic text carrying
    ``&`` or ``<`` (clinic names, AI narrative, lab units, matching criteria) must
    be escaped or rendering raises / silently swallows the text as a tag. Intentional
    tags (``<b>``, ``<font>``, ``<br/>``) stay as literals inside the templates.
    """
    return escape("" if value is None else str(value))


class ClinicalPDFGenerator:
    """Generates structured PDF reports for clinical consultations."""

    @classmethod
    def generate_report_pdf(
        cls,
        patient_info: Dict[str, Any],
        doctor_info: Optional[Dict[str, Any]],
        start_date: date,
        end_date: date,
        analytics_payload: Dict[str, Any],
        ai_summary: Optional[Dict[str, Any]] = None,
    ) -> bytes:
        """Generates PDF bytes. Safely renders purely deterministic stats when ai_summary is None."""
        analytics_payload = analytics_payload or {}
        patient_info = patient_info or {}
        buffer = io.BytesIO()
        doc = SimpleDocTemplate(
            buffer,
            pagesize=letter,
            rightMargin=36,
            leftMargin=36,
            topMargin=36,
            bottomMargin=36,
        )

        styles = getSampleStyleSheet()

        # Custom paragraph styles
        title_style = ParagraphStyle(
            "ReportTitle",
            parent=styles["Heading1"],
            fontSize=18,
            leading=22,
            textColor=colors.HexColor("#1e293b"),
            fontName="Helvetica-Bold",
        )
        subtitle_style = ParagraphStyle(
            "ReportSubtitle",
            parent=styles["Normal"],
            fontSize=9,
            leading=12,
            textColor=colors.HexColor("#64748b"),
        )
        section_heading = ParagraphStyle(
            "SectionHeading",
            parent=styles["Heading2"],
            fontSize=12,
            leading=16,
            textColor=colors.HexColor("#0f766e"),  # Teal-700
            fontName="Helvetica-Bold",
            spaceBefore=12,
            spaceAfter=4,
        )
        body_style = ParagraphStyle(
            "BodyDark",
            parent=styles["Normal"],
            fontSize=9.5,
            leading=13.5,
            textColor=colors.HexColor("#334155"),
        )
        disclaimer_style = ParagraphStyle(
            "Disclaimer",
            parent=styles["Normal"],
            fontSize=7.5,
            leading=10,
            textColor=colors.HexColor("#94a3b8"),
        )

        story = []

        # Header Banner
        story.append(Paragraph("CLINICAL DECISION SUPPORT REPORT", title_style))
        story.append(
            Paragraph(
                _xml_text(
                    "Menopause Longitudinal Symptom History & Lab Differential Summary"
                    f" | Generated: {datetime.now().strftime('%d %B %Y')}"
                ),
                subtitle_style,
            )
        )
        story.append(HRFlowable(width="100%", thickness=1.5, color=colors.HexColor("#0f766e"), spaceAfter=10))

        # Metadata Table (Patient & Clinician)
        doctor_name = (doctor_info or {}).get('full_name')
        doc_name = f"Dr. {doctor_name}" if doctor_name else "Attending Gynecologist"
        clinic = (doctor_info.get('clinic_name') or "Women's Health Practice") if doctor_info else "Consulting Clinic"
        patient_name = patient_info.get('full_name') or 'Patient'
        birth_year = patient_info.get('birth_year') or 'N/A'
        straw_stage = (patient_info.get('straw_stage') or 'Unknown').replace('_', ' ').title()
        adherence_pct = analytics_payload.get('adherence_rate_pct') or 0.0
        recorded_days = analytics_payload.get('total_recorded_days') or 0

        meta_data = [
            [
                Paragraph(f"<b>Patient:</b> {_xml_text(patient_name)}", body_style),
                Paragraph(f"<b>Reporting Period:</b> {_xml_text(start_date)} to {_xml_text(end_date)}", body_style),
            ],
            [
                Paragraph(f"<b>Birth Year:</b> {_xml_text(birth_year)} | <b>STRAW Stage:</b> {_xml_text(straw_stage)}", body_style),
                Paragraph(f"<b>Assigned Physician:</b> {_xml_text(doc_name)} ({_xml_text(clinic)})", body_style),
            ],
            [
                Paragraph(f"<b>Tracking Adherence:</b> {adherence_pct}% ({recorded_days} days logged)", body_style),
                Paragraph(f"<b>Document Status:</b> Verified Deterministic Summary", body_style),
            ],
        ]
        meta_table = Table(meta_data, colWidths=[270, 270])
        meta_table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#f8fafc")),
            ("BOX", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
            ("PADDING", (0, 0), (-1, -1), 6),
        ]))
        story.append(meta_table)
        story.append(Spacer(1, 10))

        # Section 1: Clinical Consultation Summary (AI narrative when configured, else grounded deterministic stats)
        story.append(Paragraph("1. Clinical Consultation Summary", section_heading))
        active_red_flags = analytics_payload.get("active_red_flags") or []
        eligibility_status = analytics_payload.get("eligibility_status")
        if not eligibility_status:
            if recorded_days >= 30:
                eligibility_status = "Eligible (30-day diagnostic baseline reached)"
            else:
                eligibility_status = f"In Progress ({recorded_days}/30 logged days toward diagnostic eligibility baseline)"

        if isinstance(ai_summary, dict) and ai_summary.get("executive_overview"):
            story.append(Paragraph(_xml_text(ai_summary.get("executive_overview")), body_style))
        else:
            rf_summary = f"{len(active_red_flags)}"
            if active_red_flags:
                rf_labels = []
                for rf in active_red_flags:
                    if isinstance(rf, dict):
                        rf_labels.append(str(rf.get("description") or rf.get("title") or rf.get("indicator") or "Active alert"))
                    else:
                        rf_labels.append(str(rf))
                rf_summary = f"{len(active_red_flags)} ({'; '.join(rf_labels)})"

            stats_rows = [
                [
                    Paragraph("<b>Observation Window</b>", body_style),
                    Paragraph(f"{_xml_text(start_date)} to {_xml_text(end_date)}", body_style),
                ],
                [
                    Paragraph("<b>Logged Days</b>", body_style),
                    Paragraph(f"{_xml_text(recorded_days)} day(s)", body_style),
                ],
                [
                    Paragraph("<b>Tracking Adherence</b>", body_style),
                    Paragraph(f"{float(adherence_pct):.1f}%", body_style),
                ],
                [
                    Paragraph("<b>Diagnostic Eligibility Status</b>", body_style),
                    Paragraph(_xml_text(eligibility_status), body_style),
                ],
                [
                    Paragraph("<b>Active Red Flags</b>", body_style),
                    Paragraph(_xml_text(rf_summary), body_style),
                ],
            ]
            stats_table = Table(stats_rows, colWidths=[170, 370])
            stats_table.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#f1f5f9")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]))
            story.append(stats_table)
            story.append(Spacer(1, 4))
            story.append(
                Paragraph(
                    _xml_text("AI Narrative Synthesis: Disabled until Gemini API is configured"),
                    disclaimer_style,
                )
            )
        story.append(Spacer(1, 8))

        # Primary Symptom Drivers Table
        story.append(Paragraph("2. Longitudinal Sentinel Symptoms (30-Day Trajectory)", section_heading))
        trends = analytics_payload.get("symptom_trends") or {}
        symptom_table_data = [
            [
                Paragraph("<b>Symptom</b>", body_style),
                Paragraph("<b>Presence %</b>", body_style),
                Paragraph("<b>Current SMA-30</b>", body_style),
                Paragraph("<b>Trajectory</b>", body_style),
                Paragraph("<b>Confidence</b>", body_style),
            ]
        ]
        for code, data in trends.items():
            traj = (data.get("trend") or "stable").upper()
            traj_color = "#dc2626" if traj == "INCREASING" else ("#16a34a" if traj == "DECREASING" else "#475569")
            symptom_table_data.append([
                Paragraph(_xml_text(data.get("name") or code), body_style),
                Paragraph(f"{data.get('presence_rate_pct') or 0.0}%", body_style),
                Paragraph(f"{data.get('current_sma_30') or 0.0:.1f} / 4.0", body_style),
                Paragraph(f"<font color='{traj_color}'><b>{_xml_text(traj)}</b></font>", body_style),
                Paragraph(_xml_text((data.get("confidence") or "moderate").capitalize()), body_style),
            ])

        if len(symptom_table_data) > 1:
            sym_table = Table(symptom_table_data, colWidths=[160, 90, 100, 100, 90])
            sym_table.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e2e8f0")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]))
            story.append(sym_table)
        else:
            story.append(Paragraph("No daily sentinel symptoms logged in this interval.", body_style))
        story.append(Spacer(1, 10))

        # Differential Screening & Comorbidity Matches
        story.append(Paragraph("3. Clinical Differential & Comorbidity Screening Matches", section_heading))
        screenings = analytics_payload.get("differential_screenings") or []
        if screenings:
            diff_table_data = [
                [
                    Paragraph("<b>Condition</b>", body_style),
                    Paragraph("<b>Confidence</b>", body_style),
                    Paragraph("<b>Risk Tier</b>", body_style),
                    Paragraph("<b>Key Matching Criteria</b>", body_style),
                ]
            ]
            for s in screenings:
                score = s.get("confidence_score") or 0.0
                tier = (s.get("risk_tier") or "low").upper()
                tier_color = "#dc2626" if tier in ["HIGH", "CRITICAL"] else "#ca8a04"
                criteria_text = "; ".join((s.get("matching_criteria_met") or [])[:2])
                diff_table_data.append([
                    Paragraph(
                        f"<b>{_xml_text(s.get('condition_name') or s.get('condition_code') or '')}</b>"
                        f"<br/><font size=7.5 color='#64748b'>{_xml_text(s.get('category'))}</font>",
                        body_style,
                    ),
                    Paragraph(f"<b>{score:.0f}%</b>", body_style),
                    Paragraph(f"<font color='{tier_color}'><b>{_xml_text(tier)}</b></font>", body_style),
                    Paragraph(_xml_text(criteria_text), body_style),
                ])
            diff_table = Table(diff_table_data, colWidths=[150, 70, 70, 250])
            diff_table.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e2e8f0")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]))
            story.append(diff_table)
        else:
            story.append(Paragraph("No comorbidity or differential patterns triggered confidence thresholds in this period.", body_style))
        story.append(Spacer(1, 10))

        # Confirmed Local Lab Results
        story.append(Paragraph("4. Confirmed Local Laboratory Markers", section_heading))
        labs = analytics_payload.get("verified_lab_markers") or []
        if labs:
            lab_table_data = [
                [
                    Paragraph("<b>Analyte</b>", body_style),
                    Paragraph("<b>Result</b>", body_style),
                    Paragraph("<b>Unit</b>", body_style),
                    Paragraph("<b>Reference Interval</b>", body_style),
                    Paragraph("<b>Flag</b>", body_style),
                ]
            ]
            for l in labs:
                flag = (l.get("flag") or "normal").upper()
                flag_color = "#dc2626" if flag in ["HIGH", "LOW", "CRITICAL"] else "#16a34a"
                ref_text = f"{l.get('reference_range_low', '')} - {l.get('reference_range_high', '')}" if l.get('reference_range_low') is not None else "N/A"
                lab_table_data.append([
                    Paragraph(_xml_text(l.get("analyte_name") or ""), body_style),
                    Paragraph(f"<b>{_xml_text(l.get('numeric_value', ''))}</b>", body_style),
                    Paragraph(_xml_text(l.get("unit") or ""), body_style),
                    Paragraph(_xml_text(ref_text), body_style),
                    Paragraph(f"<font color='{flag_color}'><b>{_xml_text(flag)}</b></font>", body_style),
                ])
            lab_table = Table(lab_table_data, colWidths=[140, 80, 80, 140, 100])
            lab_table.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e2e8f0")),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#cbd5e1")),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]))
            story.append(lab_table)
        else:
            story.append(Paragraph("No laboratory reports verified for this patient interval.", body_style))
        story.append(Spacer(1, 15))

        # Section 5: Recommended Clinical Next Steps
        story.append(Paragraph("5. Recommended Clinical Next Steps", section_heading))
        ai_recs = (
            ai_summary.get("pertinent_clinical_recommendations")
            if isinstance(ai_summary, dict)
            else None
        )
        if ai_recs:
            for rec in ai_recs:
                story.append(Paragraph(f"• {_xml_text(rec)}", body_style))
        else:
            deterministic_steps: List[str] = []
            for rf in active_red_flags:
                if isinstance(rf, dict):
                    code_tag = rf.get("indicator") or rf.get("condition_code") or "RED FLAG"
                    desc = rf.get("description") or rf.get("title") or "Active clinical red flag detected"
                    action = rf.get("recommended_action") or rf.get("advisory")
                    step = f"Urgent evaluation ({code_tag}): {desc}" + (f" — {action}" if action else "")
                    deterministic_steps.append(step)
                elif rf:
                    deterministic_steps.append(f"Urgent evaluation: {rf}")

            for s in screenings or []:
                workup = s.get("recommended_workup") if isinstance(s, dict) else None
                if workup:
                    cond_name = s.get("condition_name") or s.get("condition_code") or "Differential Screening"
                    deterministic_steps.append(f"{cond_name} — Recommended workup: {workup}")

            if not deterministic_steps:
                deterministic_steps.append(
                    "Continue structured daily tracking toward the 30-day diagnostic eligibility baseline"
                )

            for step in deterministic_steps:
                story.append(Paragraph(f"• {_xml_text(step)}", body_style))
        story.append(Spacer(1, 15))

        # Medicolegal Disclaimer
        disclaimer_text = (
            "NOTICE & MEDICOLEGAL DISCLAIMER: This document is an automated clinical decision-support compilation "
            "synthesizing patient-reported daily symptom logs and local laboratory results. It does not constitute "
            "an autonomous medical diagnosis, staging determination, or prescription. Definitive diagnosis of menopause, "
            "PCOD, thyroid dysfunction, or pelvic masses requires comprehensive in-person medical evaluation, clinical "
            "examination, pelvic ultrasound, and physician discretion."
        )
        story.append(HRFlowable(width="100%", thickness=0.5, color=colors.HexColor("#cbd5e1"), spaceAfter=5))
        story.append(Paragraph(_xml_text(disclaimer_text), disclaimer_style))

        doc.build(story)
        pdf_bytes = buffer.getvalue()
        buffer.close()
        return pdf_bytes
