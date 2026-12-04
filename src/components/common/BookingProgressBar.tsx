import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useLanguage } from '../../i18n';

interface BookingProgressBarProps {
  currentStep: 1 | 2 | 3 | 4;
}

export function BookingProgressBar({ currentStep }: BookingProgressBarProps) {
  const { t } = useLanguage();
  const steps = [
    { num: 1, label: t('stepService') },
    { num: 2, label: t('stepTime') },
    { num: 3, label: t('stepAddress') },
    { num: 4, label: t('stepConfirm') },
  ];

  return (
    <View style={styles.container} accessibilityRole="progressbar">
      {steps.map((step, index) => {
        const done = step.num < currentStep;
        const active = step.num === currentStep;
        return (
          <React.Fragment key={step.num}>
            <View style={styles.stepItem}>
              <View
                style={[
                  styles.circle,
                  active && styles.circleActive,
                  done && styles.circleDone,
                ]}
              >
                {done ? (
                  <Ionicons name="checkmark" size={12} color="#FFFFFF" />
                ) : (
                  <Text
                    style={[
                      styles.stepNum,
                      (active || done) && styles.stepNumActive,
                    ]}
                  >
                    {step.num}
                  </Text>
                )}
              </View>
              <Text
                style={[
                  styles.label,
                  active && styles.labelActive,
                  done && styles.labelDone,
                ]}
                numberOfLines={1}
              >
                {step.label}
              </Text>
            </View>
            {index < steps.length - 1 && (
              <View style={[styles.connector, done && styles.connectorDone]} />
            )}
          </React.Fragment>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  stepItem: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
  },
  circle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#E2E8F0',
    alignItems: 'center',
    justifyContent: 'center',
  },
  circleActive: {
    backgroundColor: '#155EEF',
  },
  circleDone: {
    backgroundColor: '#15803D',
  },
  stepNum: {
    fontSize: 11,
    fontWeight: '700',
    color: '#475569',
  },
  stepNumActive: {
    color: '#FFFFFF',
  },
  label: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748B',
  },
  labelActive: {
    color: '#155EEF',
    fontWeight: '700',
  },
  labelDone: {
    color: '#15803D',
  },
  connector: {
    flex: 1,
    height: 2,
    backgroundColor: '#E2E8F0',
    marginHorizontal: 4,
  },
  connectorDone: {
    backgroundColor: '#15803D',
  },
});
