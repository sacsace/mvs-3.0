/** 같은 프로세스의 요청들은 한 번의 스키마 보정을 공유한다. 실패하면 다음 요청에서 재시도한다. */
export const schemaInitializer = (label: string, prepare: () => Promise<void>) => {
  let ready: Promise<void> | undefined;
  return () => {
    ready ??= prepare().catch((error) => {
      ready = undefined;
      console.warn(label, error);
    });
    return ready;
  };
};
