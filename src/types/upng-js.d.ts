declare module 'upng-js' {
  const UPNG: {
    encode(
      imgs: ArrayBuffer[],
      w: number,
      h: number,
      cnum: number,
      dels?: number[],
    ): ArrayBuffer;
    decode(buffer: ArrayBuffer): {
      width: number;
      height: number;
      data: Uint8Array;
    };
    toRGBA8(img: { width: number; height: number; data: Uint8Array }): ArrayBuffer[];
  };
  export default UPNG;
}
