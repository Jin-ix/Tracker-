import io
import qrcode
from reportlab.lib.pagesizes import letter, A4
from reportlab.lib.units import mm
from reportlab.pdfgen import canvas
from reportlab.platypus import (
    SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, Image as RLImage
)
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib import colors

def generate_qr_image_bytes(payload: str) -> io.BytesIO:
    """Generate QR code PIL image bytes with Error Correction Level Q."""
    qr = qrcode.QRCode(
        version=None,
        error_correction=qrcode.constants.ERROR_CORRECT_Q,
        box_size=10,
        border=2,
    )
    qr.add_data(payload)
    qr.make(fit=True)
    img = qr.make_image(fill_color="black", back_color="white")
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    buf.seek(0)
    return buf

from reportlab.graphics.barcode import createBarcodeDrawing
from reportlab.graphics import renderSVG
from reportlab.lib.pagesizes import landscape


def generate_qr_data_url(payload: str, code_type: str = "QR") -> str:
    """Return a sharp base64 data URL (PNG for QR, SVG for DataMatrix) for preview/print grids."""
    import base64

    if code_type.upper() == "DATAMATRIX":
        drawing = createBarcodeDrawing("ECC200DataMatrix", value=payload, width=180, height=180)
        svg_str = renderSVG.drawToString(drawing)
        encoded = base64.b64encode(svg_str.encode("utf-8")).decode("ascii")
        return f"data:image/svg+xml;base64,{encoded}"

    buf = generate_qr_image_bytes(payload)
    encoded = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{encoded}"


def generate_single_label_pdf(
    part_data: dict,
    qr_payload: str,
    width_mm: float = 50.0,
    height_mm: float = 30.0,
    code_type: str = "QR"
) -> bytes:
    """
    Generates a single label PDF with custom dimensions (default 50x30 mm).
    Contains: black-on-white 2D code (QR or Data Matrix), quiet margin, backup text (ID, part number, part name).
    """
    buf = io.BytesIO()
    page_width = width_mm * mm
    page_height = height_mm * mm
    c = canvas.Canvas(buf, pagesize=(page_width, page_height))

    qr_size = 24 * mm
    qr_x = 2 * mm
    qr_y = (page_height - qr_size) / 2

    if code_type.upper() == "DATAMATRIX":
        # Draw Data Matrix code
        d = createBarcodeDrawing('ECC200DataMatrix', value=qr_payload, width=qr_size, height=qr_size)
        d.drawOn(c, qr_x, qr_y)
    else:
        # Default: QR Code with Error Correction Level Q
        qr_buf = generate_qr_image_bytes(qr_payload)
        from reportlab.lib.utils import ImageReader
        qr_img = ImageReader(qr_buf)
        c.drawImage(qr_img, qr_x, qr_y, width=qr_size, height=qr_size)

    # Printed backup text on right
    c.setFont("Helvetica-Bold", 7)
    text_x = 28 * mm
    c.drawString(text_x, page_height - 7 * mm, "PART ID:")
    c.setFont("Helvetica", 6.5)
    c.drawString(text_x, page_height - 11 * mm, str(part_data.get("id", "")))

    c.setFont("Helvetica-Bold", 7)
    c.drawString(text_x, page_height - 16 * mm, "PART NO:")
    c.setFont("Helvetica", 6.5)
    c.drawString(text_x, page_height - 20 * mm, str(part_data.get("part_number", "")))

    c.setFont("Helvetica-Bold", 7)
    c.drawString(text_x, page_height - 24 * mm, "NAME:")
    c.setFont("Helvetica", 6)
    name_str = str(part_data.get("name", ""))[:14]
    c.drawString(text_x, page_height - 28 * mm, name_str)

    c.showPage()
    c.save()
    buf.seek(0)
    return buf.getvalue()

def generate_label_sheet_pdf(
    items: list,
    labels_per_row: int = 3,
    labels_per_col: int = 8,
    code_type: str = "QR",
    page_size: str = "A4",
    orientation: str = "portrait",
    margin_mm: float = 10.0,
    gap_mm: float = 4.0,
    label_height_mm: float | None = None,
    include_part_number: bool = True,
    include_serial_lot: bool = True,
) -> bytes:
    """
    Generates a multi-page A4/Letter label sheet grid without splitting labels across pages.
    Supports configurable labels per row, page size, portrait/landscape orientation, margins, and spacing.
    """
    from reportlab.lib.utils import ImageReader

    base_size = letter if (page_size or "A4").strip().upper() == "LETTER" else A4
    sheet_size = landscape(base_size) if (orientation or "portrait").strip().lower() == "landscape" else base_size

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=sheet_size)
    page_w, page_h = sheet_size

    cols = max(1, min(6, int(labels_per_row or 3)))
    margin_pt = max(4.0, min(25.0, float(margin_mm))) * mm
    gap_pt = max(0.0, min(15.0, float(gap_mm))) * mm

    usable_w = max(40 * mm, page_w - 2 * margin_pt)
    usable_h = max(40 * mm, page_h - 2 * margin_pt)
    cell_w = (usable_w - gap_pt * (cols - 1)) / cols

    if label_height_mm is not None and label_height_mm > 0:
        target_row_h = max(24.0, min(90.0, float(label_height_mm))) * mm
        rows = max(1, int((usable_h + gap_pt) // (target_row_h + gap_pt)))
        cell_h = (usable_h - gap_pt * (rows - 1)) / rows
        if cell_h > target_row_h * 1.15:
            cell_h = target_row_h
    else:
        rows = max(1, min(12, int(labels_per_col or 8)))
        cell_h = (usable_h - gap_pt * (rows - 1)) / rows

    current_label = 0
    total_labels = len(items)

    while current_label < total_labels:
        for r in range(rows):
            for col in range(cols):
                if current_label >= total_labels:
                    break
                item = items[current_label]
                part_data = item["part"]
                qr_payload = item["qr_payload"]

                x = margin_pt + col * (cell_w + gap_pt)
                y = page_h - margin_pt - (r + 1) * cell_h - r * gap_pt

                c.setStrokeColor(colors.HexColor("#CBD5E1"))
                c.setLineWidth(0.6)
                c.roundRect(x, y, cell_w, cell_h, 2 * mm, stroke=1, fill=0)

                # Vertical card layout for narrower multi-column sheets, side-by-side otherwise
                narrow_cell = cell_w < 54 * mm
                if narrow_cell:
                    qr_size = min(cell_w - 6 * mm, cell_h * 0.56)
                    bx = x + (cell_w - qr_size) / 2
                    by = y + cell_h - qr_size - 2.5 * mm
                    if code_type.upper() == "DATAMATRIX":
                        d = createBarcodeDrawing("ECC200DataMatrix", value=qr_payload, width=qr_size, height=qr_size)
                        d.drawOn(c, bx, by)
                    else:
                        qr_img = ImageReader(generate_qr_image_bytes(qr_payload))
                        c.drawImage(qr_img, bx, by, width=qr_size, height=qr_size)

                    c.setFillColor(colors.black)
                    c.setFont("Helvetica-Bold", 7.5)
                    c.drawCentredString(x + cell_w / 2, by - 3.5 * mm, str(part_data.get("id", ""))[:22])
                    c.setFont("Helvetica", 6.5)
                    c.drawCentredString(x + cell_w / 2, by - 7.0 * mm, str(part_data.get("name", ""))[:24])
                    if include_part_number and by - 10.2 * mm > y + 1.5 * mm:
                        c.setFont("Helvetica", 6)
                        c.setFillColor(colors.HexColor("#475569"))
                        c.drawCentredString(x + cell_w / 2, by - 10.2 * mm, str(part_data.get("part_number", ""))[:22])
                else:
                    qr_size = min(cell_w * 0.42, cell_h - 5 * mm)
                    bx = x + 2.5 * mm
                    by = y + (cell_h - qr_size) / 2
                    if code_type.upper() == "DATAMATRIX":
                        d = createBarcodeDrawing("ECC200DataMatrix", value=qr_payload, width=qr_size, height=qr_size)
                        d.drawOn(c, bx, by)
                    else:
                        qr_img = ImageReader(generate_qr_image_bytes(qr_payload))
                        c.drawImage(qr_img, bx, by, width=qr_size, height=qr_size)

                    tx = bx + qr_size + 3 * mm
                    max_chars = max(14, int((cell_w - qr_size - 7 * mm) / (1.8 * mm)))
                    c.setFillColor(colors.black)
                    c.setFont("Helvetica-Bold", 7.5)
                    c.drawString(tx, y + cell_h - 6.5 * mm, str(part_data.get("id", ""))[:max_chars])

                    c.setFont("Helvetica-Bold", 6.5)
                    c.drawString(tx, y + cell_h - 11.2 * mm, str(part_data.get("name", ""))[:max_chars])

                    next_y = y + cell_h - 15.8 * mm
                    c.setFont("Helvetica", 6)
                    c.setFillColor(colors.HexColor("#334155"))
                    if include_part_number and next_y > y + 2 * mm:
                        c.drawString(tx, next_y, f"Part No: {str(part_data.get('part_number', ''))}"[:max_chars])
                        next_y -= 4.2 * mm
                    if include_serial_lot and next_y > y + 2 * mm:
                        c.drawString(tx, next_y, f"Lot: {str(part_data.get('lot', '—'))}"[:max_chars])

                current_label += 1
            if current_label >= total_labels:
                break
        c.showPage()

    c.save()
    buf.seek(0)
    return buf.getvalue()

def generate_delivery_challan_pdf(
    shipment_data: dict,
    items_data: list,
    from_loc_data: dict,
    to_loc_data: dict,
    company_details: dict = None
) -> bytes:
    """
    Generates a delivery challan PDF containing:
    - Company details
    - Challan number & date
    - From & To location details
    - Vehicle, driver, transporter
    - GST & e-way bill
    - Itemized parts table
    - Consignment QR code
    - Sender & receiver signature blocks
    """
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, rightMargin=20*mm, leftMargin=20*mm, topMargin=15*mm, bottomMargin=15*mm)
    styles = getSampleStyleSheet()
    story = []

    if not company_details:
        company_details = {
            "name": "Mechanical Parts Tracking System",
            "address": "",
            "gst": "",
            "contact": ""
        }

    # Header
    title_style = ParagraphStyle(
        "HeaderTitle",
        parent=styles["Heading1"],
        fontSize=14,
        leading=18,
        alignment=1, # Center
        textColor=colors.navy
    )
    sub_style = ParagraphStyle(
        "HeaderSub",
        parent=styles["Normal"],
        fontSize=8,
        leading=11,
        alignment=1,
        textColor=colors.dimgrey
    )
    
    comp_name = company_details.get("name") or "Mechanical Parts Tracking System"
    comp_gst = company_details.get("gst") or company_details.get("gstin") or ""
    comp_addr = company_details.get("address") or ""
    comp_contact = company_details.get("contact") or ""
    sub_parts = [p for p in [comp_addr, f"GSTIN: {comp_gst}" if comp_gst else "", f"Contact: {comp_contact}" if comp_contact else ""] if p]

    story.append(Paragraph(comp_name, title_style))
    if sub_parts:
        story.append(Paragraph("<br/>".join(sub_parts), sub_style))
    story.append(Spacer(1, 5*mm))

    # Title Banner
    banner_style = ParagraphStyle(
        "DocTitle",
        parent=styles["Heading2"],
        fontSize=12,
        alignment=1,
        textColor=colors.whitesmoke
    )
    banner_data = [[Paragraph("DELIVERY CHALLAN", banner_style)]]
    banner_table = Table(banner_data, colWidths=[170*mm])
    banner_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.HexColor("#1e3a8a")),
        ('ALIGN', (0,0), (-1,-1), 'CENTER'),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
        ('TOPPADDING', (0,0), (-1,-1), 4),
    ]))
    story.append(banner_table)
    story.append(Spacer(1, 4*mm))

    # Meta Table (Challan Info + QR)
    # Challan QR payload for scanning full consignment
    challan_qr_payload = f"CHALLAN|{shipment_data.get('id')}|{shipment_data.get('challan_number')}"
    qr_buf = generate_qr_image_bytes(challan_qr_payload)
    qr_img = RLImage(qr_buf, width=28*mm, height=28*mm)

    meta_text = f"""
    <b>Challan No:</b> {shipment_data.get('challan_number')}<br/>
    <b>Challan Date:</b> {str(shipment_data.get('challan_date'))[:10]}<br/>
    <b>GST No:</b> {shipment_data.get('gst_number') or 'N/A'}<br/>
    <b>E-Way Bill:</b> {shipment_data.get('eway_bill_number') or 'N/A'}
    """
    transport_text = f"""
    <b>Transporter:</b> {shipment_data.get('transporter') or 'Direct'}<br/>
    <b>Vehicle No:</b> {shipment_data.get('vehicle_number') or 'N/A'}<br/>
    <b>Driver Name:</b> {shipment_data.get('driver_name') or 'N/A'}<br/>
    <b>Driver Phone:</b> {shipment_data.get('driver_phone') or 'N/A'}
    """
    
    p_meta = Paragraph(meta_text, styles["Normal"])
    p_trans = Paragraph(transport_text, styles["Normal"])
    
    top_table = Table([
        [p_meta, p_trans, qr_img]
    ], colWidths=[65*mm, 70*mm, 35*mm])
    top_table.setStyle(TableStyle([
        ('VALIGN', (0,0), (-1,-1), 'MIDDLE'),
        ('LINEBELOW', (0,0), (-1,-1), 0.5, colors.grey),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
    ]))
    story.append(top_table)
    story.append(Spacer(1, 3*mm))

    # From / To Table
    from_text = f"""
    <b>DISPATCHED FROM:</b><br/>
    <b>{from_loc_data.get('name', 'N/A')}</b> ({from_loc_data.get('id', '')})<br/>
    {from_loc_data.get('address', '')}<br/>
    Contact: {from_loc_data.get('contact', 'N/A')}
    """
    to_text = f"""
    <b>DELIVER TO:</b><br/>
    <b>{to_loc_data.get('name', 'N/A')}</b> ({to_loc_data.get('id', '')})<br/>
    {to_loc_data.get('address', '')}<br/>
    Contact: {to_loc_data.get('contact', 'N/A')}
    """
    loc_table = Table([
        [Paragraph(from_text, styles["Normal"]), Paragraph(to_text, styles["Normal"])]
    ], colWidths=[85*mm, 85*mm])
    loc_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,-1), colors.whitesmoke),
        ('BOX', (0,0), (-1,-1), 0.5, colors.lightgrey),
        ('TOPPADDING', (0,0), (-1,-1), 4),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
    ]))
    story.append(loc_table)
    story.append(Spacer(1, 4*mm))

    # Items Table
    headers = ["Sr", "Part ID", "Part Number", "Description", "Lot / Serial", "Qty", "Condition"]
    data_rows = [headers]
    for idx, itm in enumerate(items_data, 1):
        data_rows.append([
            str(idx),
            itm.get("part_id", ""),
            itm.get("part_number", ""),
            itm.get("part_name", "")[:20],
            f"{itm.get('lot', '')} / {itm.get('serial', '')}",
            str(itm.get("quantity_sent", 1)),
            itm.get("condition", "OK")
        ])
    
    items_table = Table(data_rows, colWidths=[10*mm, 35*mm, 30*mm, 45*mm, 30*mm, 10*mm, 10*mm])
    items_table.setStyle(TableStyle([
        ('BACKGROUND', (0,0), (-1,0), colors.HexColor("#334155")),
        ('TEXTCOLOR', (0,0), (-1,0), colors.whitesmoke),
        ('FONTNAME', (0,0), (-1,0), 'Helvetica-Bold'),
        ('FONTSIZE', (0,0), (-1,0), 8),
        ('ALIGN', (0,0), (-1,-1), 'CENTER'),
        ('ALIGN', (3,1), (3,-1), 'LEFT'),
        ('GRID', (0,0), (-1,-1), 0.5, colors.grey),
        ('TOPPADDING', (0,0), (-1,-1), 4),
        ('BOTTOMPADDING', (0,0), (-1,-1), 4),
    ]))
    story.append(items_table)
    story.append(Spacer(1, 5*mm))

    # Remarks
    if shipment_data.get("remarks"):
        story.append(Paragraph(f"<b>Remarks:</b> {shipment_data.get('remarks')}", styles["Normal"]))
        story.append(Spacer(1, 4*mm))

    # Signatures
    sig_data = [
        [
            Paragraph("<b>Prepared / Dispatched By:</b><br/><br/><br/>______________________<br/>Authorized Signatory", styles["Normal"]),
            Paragraph("<b>Driver's Signature:</b><br/><br/><br/>______________________<br/>Goods received in good order", styles["Normal"]),
            Paragraph("<b>Receiver's Verification:</b><br/><br/><br/>______________________<br/>Stamp & Signature", styles["Normal"])
        ]
    ]
    sig_table = Table(sig_data, colWidths=[55*mm, 55*mm, 60*mm])
    sig_table.setStyle(TableStyle([
        ('ALIGN', (0,0), (-1,-1), 'CENTER'),
        ('VALIGN', (0,0), (-1,-1), 'BOTTOM'),
        ('TOPPADDING', (0,0), (-1,-1), 10),
    ]))
    story.append(sig_table)

    doc.build(story)
    buf.seek(0)
    return buf.getvalue()
