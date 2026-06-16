import { Bee } from '@ethersphere/bee-js';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

const BEE_URL = 'http://10.0.2.2:1633';

type TestResult = { name: string; passed: boolean; error?: string };

async function getUsableBatchId(bee: Bee): Promise<string> {
  const batches = await bee.getPostageBatches();
  const usable = batches.find(b => b.usable);
  if (!usable) throw new Error('No usable postage batch found on the Bee node');
  return usable.batchID.toString();
}

const SENTINEL = 'BEE_JS_TEST:';

async function runTests(bee: Bee): Promise<TestResult[]> {
  const results: TestResult[] = [];

  const run = async (name: string, fn: () => Promise<void>) => {
    try {
      await fn();
      results.push({ name, passed: true });
      console.log(`${SENTINEL} PASS: ${name}`);
    } catch (e) {
      const error = String(e);
      results.push({ name, passed: false, error });
      console.log(`${SENTINEL} FAIL: ${name}: ${error}`);
    }
  };

  await run('node health check', async () => {
    const healthy = await bee.isConnected();
    if (!healthy) throw new Error('Bee node not healthy');
  });

  await run('upload and download data', async () => {
    const data = new Uint8Array([1, 2, 3, 4, 5]);
    const batchId = await getUsableBatchId(bee);
    const { reference } = await bee.uploadData(batchId, data);
    const downloaded = await bee.downloadData(reference);
    if (!downloaded.equals(data)) {
      throw new Error('Downloaded data does not match uploaded data');
    }
  });

  await run('upload and download file', async () => {
    const content = 'hello from react native';
    const batchId = await getUsableBatchId(bee);
    const { reference } = await bee.uploadFile(batchId, content, 'test.txt');
    const file = await bee.downloadFile(reference);
    const text = file.data.toUtf8();
    if (text !== content) throw new Error(`Content mismatch: ${text}`);
  });

  return results;
}

export default function App() {
  const [results, setResults] = useState<TestResult[]>([]);
  const [status, setStatus] = useState<'running' | 'done' | 'error'>('running');
  const [initError, setInitError] = useState<string | null>(null);

  useEffect(() => {
    const bee = new Bee(BEE_URL);
    runTests(bee)
      .then(r => {
        setResults(r);
        setStatus('done');
        const passed = r.filter(x => x.passed).length;
        const failed = r.filter(x => !x.passed).length;
        console.log(`${SENTINEL} SUMMARY: ${passed} passed, ${failed} failed`);
        console.log(`${SENTINEL} DONE`);
      })
      .catch(e => {
        const error = String(e);
        setInitError(error);
        setStatus('error');
        console.log(`${SENTINEL} ERROR: ${error}`);
        console.log(`${SENTINEL} DONE`);
      });
  }, []);

  const passed = results.filter(r => r.passed).length;
  const failed = results.filter(r => !r.passed).length;

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text testID="status" style={styles.status}>
        {status}
      </Text>
      {initError && (
        <Text testID="init-error" style={styles.error}>
          {initError}
        </Text>
      )}
      {results.map(r => (
        <View key={r.name} style={styles.result}>
          <Text
            testID={`result-${r.name}`}
            style={r.passed ? styles.pass : styles.fail}
          >
            {r.passed ? 'PASS' : 'FAIL'}: {r.name}
          </Text>
          {r.error && (
            <Text testID={`error-${r.name}`} style={styles.error}>
              {r.error}
            </Text>
          )}
        </View>
      ))}
      {status === 'done' && (
        <Text testID="summary" style={styles.summary}>
          {passed} passed, {failed} failed
        </Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, backgroundColor: '#fff', flexGrow: 1 },
  status: { fontSize: 18, fontWeight: 'bold', marginBottom: 12 },
  result: { marginBottom: 8 },
  pass: { color: 'green' },
  fail: { color: 'red' },
  error: { color: 'red', fontSize: 12 },
  summary: { marginTop: 16, fontWeight: 'bold' },
});
