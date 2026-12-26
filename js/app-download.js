// 휴대폰 게임 앱의 새 설치 파일 주소 찾기 (2026-12-27, 연구실 메뉴). DOM을 쓰지 않음 (테스트에서도 import)
// 설치 파일 이름은 새 버전마다 바뀌므로, 누를 때마다 게임 폴더의 version.json을 읽어 그 안의 apkUrl(같은 폴더의 파일 이름)로 간다

// 파일 이름만 받는다: 경로(/, \), 다른 주소(:), 물음표·% 등이 있거나 .apk로 끝나지 않으면 쓰지 않는다
const APK_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}\.apk$/;

export function apkUrlFrom(info, versionUrl) {
  const name = info?.apkUrl;
  return typeof name === 'string' && APK_NAME.test(name) ? new URL(name, versionUrl).href : null;
}

// 새 설치 파일 주소. 못 읽거나 값이 이상하면 null (부르는 쪽이 안내를 보인다)
export async function latestApkUrl(versionUrl, { fetch = globalThis.fetch, timeout = 10000 } = {}) {
  try {
    const res = await fetch(versionUrl, { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(timeout) });
    return res.ok ? apkUrlFrom(await res.json(), versionUrl) : null;
  } catch {
    return null;
  }
}
