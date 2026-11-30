import React, { useEffect, useRef } from 'react';
import { BackHandler } from 'react-native';
import { CreateBotScreen } from '../../garage/screens/CreateBotScreen';
import { useFirstRun } from '../FirstRunContext';

/** D6 Create Bot route slot — reached from the Ludus Create Bot carousel card. */
export function CreateBotSlot(): React.ReactElement {
  const { goBack, goTo } = useFirstRun();
  const screenGoBackRef = useRef<() => void>(goBack);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      screenGoBackRef.current();
      return true;
    });
    return () => sub.remove();
  }, []);

  return (
    <CreateBotScreen
      onBack={goBack}
      onCreated={() => goTo('Stable')}
      bindBackHandler={(handler) => {
        screenGoBackRef.current = handler;
      }}
    />
  );
}
