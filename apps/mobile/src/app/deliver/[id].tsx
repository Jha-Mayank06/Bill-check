import { useRef, useState } from 'react';
import { Image, Platform, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as ImagePicker from 'expo-image-picker';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, LocalFile } from '@/api';
import { SignaturePad, SignaturePadHandle } from '@/components/SignaturePad';
import { Button, Card, ErrorBox, Field, Loading, SectionTitle } from '@/components/ui';
import { colors } from '@/theme';

export default function Deliver() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const bill = useQuery({ queryKey: ['bill', id], queryFn: () => api.getBill(id) });
  const [photo, setPhoto] = useState<LocalFile | null>(null);
  const [name, setName] = useState('');
  const [signed, setSigned] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pad = useRef<SignaturePadHandle>(null);

  const takePhoto = async () => {
    setError(null);
    try {
      let res: ImagePicker.ImagePickerResult;
      if (Platform.OS === 'web') {
        res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.6 });
      } else {
        const perm = await ImagePicker.requestCameraPermissionsAsync();
        if (!perm.granted) return setError('Camera permission is needed to take the delivery photo.');
        res = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.5, exif: false });
      }
      if (!res.canceled && res.assets[0]) setPhoto({ uri: res.assets[0].uri, previewUri: res.assets[0].uri });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const submit = async () => {
    if (!photo) return setError('Take the delivery photo first.');
    setBusy(true);
    setError(null);
    try {
      const sig = await pad.current?.capture();
      if (!sig) {
        setBusy(false);
        return setError('Ask the customer to sign in the box.');
      }
      const updated = await api.deliver(id, photo, sig, name.trim() || undefined);
      qc.setQueryData(['bill', id], updated);
      qc.invalidateQueries({ queryKey: ['bills'] });
      router.back();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (bill.isLoading) return <Loading />;
  const b = bill.data;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 40, maxWidth: 640, width: '100%', alignSelf: 'center' }} keyboardShouldPersistTaps="handled">
      {b ? (
        <Text style={{ color: colors.muted, marginBottom: 12 }}>
          {b.partyName} · {b.billNo}
        </Text>
      ) : null}
      {error ? <ErrorBox message={error} /> : null}

      <SectionTitle>1. Photo of the delivered goods</SectionTitle>
      <Card>
        {photo ? (
          <Image source={{ uri: photo.previewUri ?? photo.uri }} style={{ width: '100%', aspectRatio: 4 / 3, borderRadius: 10, marginBottom: 12, backgroundColor: '#E7E5E4' }} />
        ) : (
          <Text style={{ color: colors.muted, marginBottom: 12 }}>Show the goods at the customer's place, with the house or shop in the picture if you can.</Text>
        )}
        <Button title={photo ? 'Retake photo' : 'Take photo'} icon="camera" variant={photo ? 'secondary' : 'primary'} onPress={takePhoto} />
      </Card>

      <SectionTitle>2. Who received it (optional)</SectionTitle>
      <Card>
        <Field label="Receiver's name" value={name} onChangeText={setName} placeholder={b?.partyName} />
      </Card>

      <SectionTitle>3. Customer signature</SectionTitle>
      <Card>
        <SignaturePad ref={pad} onChange={setSigned} />
      </Card>

      <Button big icon="checkmark-circle" title="Confirm delivery" onPress={submit} loading={busy} disabled={!photo || !signed} />
      <Text style={{ textAlign: 'center', color: colors.muted, marginTop: 10, fontSize: 13 }}>After this the bill is closed and can't be changed.</Text>
    </ScrollView>
  );
}
