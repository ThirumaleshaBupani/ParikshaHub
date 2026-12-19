import PDFDocument from "pdfkit";

export interface AdmitCardData {
  admitCardNo: string;
  applicationNo: string;
  fullName: string;
  centreName: string;
  centreCode: string;
  district: string;
  address: string;
  seatNumber: string;
  shiftName: string;
  startTime: Date;
  endTime: Date;
}

export function generateAdmitCardPDF(
  data: AdmitCardData
): Promise<Buffer> {

  return new Promise((resolve, reject) => {

    const doc = new PDFDocument({
      size: "A4",
      margin: 50
    });

    const chunks: Buffer[] = [];

    doc.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
    });

    doc.on("end", () => {
      resolve(Buffer.concat(chunks));
    });

    doc.on("error", reject);

    // Header

    doc
      .font("Helvetica-Bold")
      .fontSize(24)
      .fillColor("#17365D")
      .text("PARIKSHAHUB", {
        align: "center"
      });

    doc.moveDown(0.5);

    doc
      .fontSize(16)
      .text("EXAMINATION ADMIT CARD", {
        align: "center"
      });

    doc.moveDown();

    doc
      .strokeColor("#17365D")
      .moveTo(50, doc.y)
      .lineTo(545, doc.y)
      .stroke();

    doc.moveDown();

    // Candidate details

    doc
      .fontSize(14)
      .fillColor("#17365D")
      .text("CANDIDATE DETAILS");

    doc.moveDown(0.5);

    doc
      .font("Helvetica")
      .fontSize(12)
      .fillColor("black");

    doc.text(`Admit Card Number: ${data.admitCardNo}`);
    doc.moveDown(0.5);

    doc.text(`Application Number: ${data.applicationNo}`);
    doc.moveDown(0.5);

    doc.text(`Candidate Name: ${data.fullName}`);
    doc.moveDown();

    // Examination details

    doc
      .font("Helvetica-Bold")
      .fontSize(14)
      .fillColor("#17365D")
      .text("EXAMINATION DETAILS");

    doc.moveDown(0.5);

    doc
      .font("Helvetica")
      .fontSize(12)
      .fillColor("black");

    doc.text(`Centre Code: ${data.centreCode}`);
    doc.moveDown(0.5);

    doc.text(`Centre Name: ${data.centreName}`);
    doc.moveDown(0.5);

    doc.text(`District: ${data.district}`);
    doc.moveDown(0.5);

    doc.text(`Address: ${data.address}`);
    doc.moveDown(0.5);

    doc.text(`Seat Number: ${data.seatNumber}`);
    doc.moveDown(0.5);

    doc.text(`Shift: ${data.shiftName}`);
    doc.moveDown(0.5);

    const examDate = data.startTime.toLocaleDateString(
      "en-IN",
      {
        timeZone: "Asia/Kolkata",
        day: "2-digit",
        month: "long",
        year: "numeric"
      }
    );

    const startTime = data.startTime.toLocaleTimeString(
      "en-IN",
      {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit"
      }
    );

    const endTime = data.endTime.toLocaleTimeString(
      "en-IN",
      {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit"
      }
    );

    doc.text(`Examination Date: ${examDate}`);
    doc.moveDown(0.5);

    doc.text(`Time: ${startTime} - ${endTime} IST`);

    doc.moveDown(1.5);

    // Instructions

    doc
      .font("Helvetica-Bold")
      .fontSize(14)
      .fillColor("#17365D")
      .text("IMPORTANT INSTRUCTIONS");

    doc.moveDown(0.5);

    doc
      .font("Helvetica")
      .fontSize(11)
      .fillColor("black");

    doc.text("1. Carry a printed copy of this admit card.");
    doc.moveDown(0.5);

    doc.text("2. Carry a valid government-issued photo ID.");
    doc.moveDown(0.5);

    doc.text("3. Report 30 minutes before the examination.");
    doc.moveDown(0.5);

    doc.text("4. Follow examination centre instructions.");

    doc.moveDown(2);

    doc
      .fontSize(10)
      .fillColor("gray")
      .text(
        "Computer-generated admit card | ParikshaHub",
        {
          align: "center"
        }
      );

    doc.end();
  });
}