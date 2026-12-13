import { MediaApiError } from "../errors";
import { prepareImages, uploadPreparedBatch } from "../upload";

const mockInit = jest.fn();
const mockComplete = jest.fn();
const mockProcess = jest.fn();
const mockSha = jest.fn();
const mockDims = jest.fn();

jest.mock("../api", () => ({
  mediaUploadInit: (...a: unknown[]) => mockInit(...a),
  mediaUploadComplete: (...a: unknown[]) => mockComplete(...a),
}));

jest.mock("../../../lib/platform", () => ({
  imageProcessor: { process: (...a: unknown[]) => mockProcess(...a) },
  blobSha256Hex: (...a: unknown[]) => mockSha(...a),
  blobDimensions: (...a: unknown[]) => mockDims(...a),
}));

describe("uploadPreparedBatch (FLOW-10)", () => {
  beforeEach(() => {
    mockInit.mockReset();
    mockComplete.mockReset();
    mockProcess.mockReset();
    mockSha.mockReset();
    mockDims.mockReset();
  });

  it("30장을 넘기면 TOO_MANY", async () => {
    await expect(
      prepareImages(
        Array.from({ length: 31 }, (_, i) => ({
          clientId: `c${i}`,
          mime: "image/jpeg",
          source: new Blob([`x${i}`], { type: "image/jpeg" }),
        })),
      ),
    ).rejects.toMatchObject({ code: "TOO_MANY" });
  });

  it("init→memory PUT 생략→complete 순으로 올린다", async () => {
    const lg = new Blob([new Uint8Array([0xff, 0xd8, 0xff])], { type: "image/jpeg" });
    mockProcess.mockResolvedValue(lg);
    mockSha.mockResolvedValue("a".repeat(64));
    mockDims.mockResolvedValue({ width: 100, height: 80 });

    const mediaId = "m1111111-1111-4111-8111-111111111111";
    const reservationId = "r1111111-1111-4111-8111-111111111111";
    mockInit.mockResolvedValue({
      reservation_id: reservationId,
      expires_at: "2099-01-01T00:00:00Z",
      files: [
        {
          client_id: "tmp-1",
          media_id: mediaId,
          uploads: {
            lg: { url: "memory://local/lg", headers: { "Content-Type": "image/jpeg" } },
            th: { url: "memory://local/th", headers: {} },
          },
        },
      ],
    });
    mockComplete.mockResolvedValue({ ready: [mediaId], rejected: [] });

    const prepared = await prepareImages([
      {
        clientId: "tmp-1",
        mime: "image/jpeg",
        source: new Blob(["raw"], { type: "image/jpeg" }),
      },
    ]);

    const progress: number[] = [];
    const result = await uploadPreparedBatch({
      clubId: "c1111111-1111-4111-8111-111111111111",
      albumId: "a1111111-1111-4111-8111-111111111111",
      files: prepared,
      onProgress: (p) => progress.push(p.done),
    });

    expect(mockInit).toHaveBeenCalled();
    expect(mockComplete).toHaveBeenCalledWith({
      reservationId,
      completed: [mediaId],
      failed: [],
    });
    expect(result.ready).toEqual([mediaId]);
    expect(progress.at(-1)).toBe(1);
  });

  it("한도 초과 시 MediaApiError를 그대로 올린다", async () => {
    mockInit.mockRejectedValue(new MediaApiError("QUOTA_EXCEEDED"));
    await expect(
      uploadPreparedBatch({
        clubId: "c1111111-1111-4111-8111-111111111111",
        albumId: "a1111111-1111-4111-8111-111111111111",
        files: [
          {
            clientId: "tmp-1",
            mime: "image/jpeg",
            sha256: "b".repeat(64),
            width: 10,
            height: 10,
            lgBlob: new Blob(["x"]),
            thBlob: new Blob(["y"]),
            variants: { orig: 0, lg: 1, th: 1 },
          },
        ],
      }),
    ).rejects.toMatchObject({ code: "QUOTA_EXCEEDED" });
  });
});
