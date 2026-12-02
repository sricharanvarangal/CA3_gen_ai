declare module 'pdf-parse' {
  type PdfData = { text: string };
  function pdfParse(dataBuffer: Buffer): Promise<PdfData>;
  export default pdfParse;
}
