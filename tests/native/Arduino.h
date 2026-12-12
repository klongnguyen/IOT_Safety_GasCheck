#pragma once
#include <cstdio>
#define INPUT 0
#define OUTPUT 1
#define HIGH 1
#define LOW 0
#define portMAX_DELAY 0xffffffff
using SemaphoreHandle_t = void*;
inline SemaphoreHandle_t xSemaphoreCreateMutex() { return (void*)1; }
inline void xSemaphoreTake(SemaphoreHandle_t, unsigned long) {}
inline void xSemaphoreGive(SemaphoreHandle_t) {}
inline int pins[64] = {};
inline int analogRead(int) { return 680; }
inline void pinMode(int, int) {}
inline void digitalWrite(int pin, int value) { pins[pin] = value; }
inline int pwmFrequency[16] = {};
inline int pwmDuty[16] = {};
inline int pwmPin[16] = {};
inline void ledcSetup(int channel,int frequency,int) { pwmFrequency[channel] = frequency; }
inline void ledcAttachPin(int pin,int channel) { pwmPin[channel] = pin; }
inline void ledcWrite(int channel,int duty) { pwmDuty[channel] = duty; }
inline long map(long v,long a,long b,long c,long d) { return (v-a)*(d-c)/(b-a)+c; }
inline unsigned long millis() { return 5000; }
struct SerialStub { void println(const char*){}; };
inline SerialStub Serial;
