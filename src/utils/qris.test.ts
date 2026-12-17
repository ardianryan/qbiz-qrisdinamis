import { assertEquals } from "@std/assert";
import QRCode from "npm:qrcode";
import {
  parseEMVCo,
  serializeEMVCo,
  computeCRC16,
  generateDynamicQRIS,
  inspectQRISPayload,
  decodeQRISFromImage,
  DEFAULT_MOCK_STATIC_QRIS,
} from "./qris.ts";

Deno.test("parseEMVCo - should parse raw tags correctly", () => {
  const payload = "0002010102116304ABCD";
  const tags = parseEMVCo(payload);
  assertEquals(tags.get("00"), "01");
  assertEquals(tags.get("01"), "11");
  assertEquals(tags.get("63"), "ABCD");
});

Deno.test("serializeEMVCo - should serialize tags while skipping CRC tag 63", () => {
  const tags = new Map<string, string>([
    ["00", "01"],
    ["01", "11"],
    ["63", "ABCD"]
  ]);
  const serialized = serializeEMVCo(tags);
  assertEquals(serialized, "000201010211");
});

Deno.test("computeCRC16 - should calculate correct CRC-16-CCITT checksum", () => {
  const data = "123456789";
  const crc = computeCRC16(data);
  assertEquals(crc, "29B1");
});

Deno.test("generateDynamicQRIS - should inject transaction amount and dynamic indicator while preserving tags", () => {
  const staticPayload = "00020101021151260016ID.CO.QRIS.WWW020412345802ID6304ABCD";
  const dynamic = generateDynamicQRIS(staticPayload, 25000, "inv_test_999");
  
  const tags = parseEMVCo(dynamic);
  assertEquals(tags.get("01"), "12"); // Initiation Method should be 12 (Dynamic)
  assertEquals(tags.get("54"), "25000"); // Amount tag 54 should be set
  assertEquals(tags.get("58"), "ID"); // Tag 58 should be preserved
});

Deno.test("generateDynamicQRIS - should correctly convert real GoPay/GoFood QRIS to dynamic", () => {
  const realGoPayStatic = "00020101021126610014COM.GO-JEK.WWW01189360091435575271210210G5575271210303UMI51440014ID.CO.QRIS.WWW0215ID10253801132960303UMI5204504553033605802ID5920Mango Teknusa, MGRSR6009MOJOKERTO61056131762070703A0163044ACC";
  const dynamic = generateDynamicQRIS(realGoPayStatic, 5001);
  
  const tags = parseEMVCo(dynamic);
  assertEquals(tags.get("01"), "12");
  assertEquals(tags.get("54"), "5001");
  assertEquals(tags.get("58"), "ID");
  assertEquals(tags.get("62"), "0703A01"); // Tag 62 terminal label must be preserved untouched!
  assertEquals(tags.get("59"), "Mango Teknusa, MGRSR");
});

Deno.test("DEFAULT_MOCK_STATIC_QRIS - should pass strict EMVCo and CRC-16 inspection", () => {
  const info = inspectQRISPayload(DEFAULT_MOCK_STATIC_QRIS);
  assertEquals(info.valid, true);
  assertEquals(info.crcValid, true);
  assertEquals(info.hasNationalTag51, true);
  assertEquals(info.nmid, "ID1020084534433");
  assertEquals(info.merchantName, "Resto Ayam Bakar Cbk");
});

Deno.test("generateDynamicQRIS - should strip Tag 55 tip indicator and preserve 6304 inside tag values", () => {
  const staticWithTipAnd6304Postal =
    "00020101021151440014ID.CO.QRIS.WWW0215ID10253801132960303UMI5204504553033605502015802ID5910TOKO TEST 6007JAKARTA61056304163040000";
  const dynamic = generateDynamicQRIS(staticWithTipAnd6304Postal, 15000);
  const tags = parseEMVCo(dynamic);
  assertEquals(tags.get("01"), "12");
  assertEquals(tags.get("54"), "15000");
  assertEquals(tags.has("55"), false);
  assertEquals(tags.get("61"), "63041");
  const info = inspectQRISPayload(dynamic);
  assertEquals(info.valid, true);
  assertEquals(info.crcValid, true);
});

Deno.test("generateDynamicQRIS - should support STATIC_WITH_AMOUNT (01=11) fallback mode", () => {
  const realGoPayStatic = "00020101021126610014COM.GO-JEK.WWW01189360091435575271210210G5575271210303UMI51440014ID.CO.QRIS.WWW0215ID10253801132960303UMI5204504553033605802ID5920Mango Teknusa, MGRSR6009MOJOKERTO61056131762070703A0163044ACC";
  const staticWithAmt = generateDynamicQRIS(realGoPayStatic, 27500, undefined, "STATIC_WITH_AMOUNT");
  const tags = parseEMVCo(staticWithAmt);
  assertEquals(tags.get("01"), "11");
  assertEquals(tags.get("54"), "27500");
  const info = inspectQRISPayload(staticWithAmt);
  assertEquals(info.valid, true);
  assertEquals(info.crcValid, true);
});

Deno.test("decodeQRISFromImage - should decode generated QRIS PNG accurately", async () => {
  const tmpFile = await Deno.makeTempFile({ suffix: ".png" });
  try {
    await QRCode.toFile(tmpFile, DEFAULT_MOCK_STATIC_QRIS, { width: 400, margin: 2 });
    const decoded = await decodeQRISFromImage(tmpFile);
    assertEquals(decoded, DEFAULT_MOCK_STATIC_QRIS);
  } finally {
    await Deno.remove(tmpFile);
  }
});

