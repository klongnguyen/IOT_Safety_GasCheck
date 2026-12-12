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
inline void ledcSetup(int,int,int) {}
inline void ledcAttachPin(int,int) {}
inline void ledcWrite(int,int) {}
inline long map(long v,long a,long b,long c,long d) { return (v-a)*(d-c)/(b-a)+c; }
inline unsigned long millis() { return 5000; }
struct SerialStub { void println(const char*){}; };
inline SerialStub Serial;
