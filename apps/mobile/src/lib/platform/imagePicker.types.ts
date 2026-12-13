/** 기기에서 고른 이미지 (압축 전). 웹은 Blob, 네이티브는 uri. */
export type PickedImage = {
  /** 화면·테스트용 임시 id */
  clientId: string;
  mime: string;
  /** 원본 바이트 (웹) 또는 파일 uri (네이티브) */
  source: Blob | string;
  name?: string;
};

export type ImagePicker = {
  /** 최대 maxCount장. 취소하면 빈 배열. */
  pickImages(maxCount: number): Promise<PickedImage[]>;
};
