import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';

export async function pickCustomPlaylistCover(playlistId: string): Promise<string | null> {
  const res = await DocumentPicker.getDocumentAsync({
    type: 'image/*',
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (res.canceled || !res.assets?.length) return null;

  const asset = res.assets[0];
  if (!asset?.uri) return null;

  if (Platform.OS === 'web' || !FileSystem.documentDirectory) {
    return asset.uri;
  }

  const dir = `${FileSystem.documentDirectory}playlist-covers/`;
  try {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  } catch {
    // directory may already exist
  }

  const extMatch = asset.name?.match(/\.(png|jpe?g|webp|gif)$/i);
  const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
  const safeId = playlistId.replace(/[^A-Za-z0-9_-]/g, '_');
  const dest = `${dir}${safeId}_${Date.now()}.${ext}`;
  try {
    await FileSystem.copyAsync({ from: asset.uri, to: dest });
    return dest;
  } catch {
    return asset.uri;
  }
}
