@file:Suppress("unused", "NOTHING_TO_INLINE")

package io.github.axisangles.ktmath

import kotlinx.serialization.Serializable
import kotlin.math.*

@JvmInline
@Serializable
value class Vector3(val x: Float, val y: Float, val z: Float) {
	companion object {
		val NULL = Vector3(0f, 0f, 0f)
		val POS_X = Vector3(1f, 0f, 0f)
		val POS_Y = Vector3(0f, 1f, 0f)
		val POS_Z = Vector3(0f, 0f, 1f)
		val NEG_X = Vector3(-1f, 0f, 0f)
		val NEG_Y = Vector3(0f, -1f, 0f)
		val NEG_Z = Vector3(0f, 0f, -1f)
	}

	operator fun component1() = x
	operator fun component2() = y
	operator fun component3() = z

	inline operator fun unaryMinus() = Vector3(-x, -y, -z)

	inline operator fun plus(that: Vector3) = Vector3(
		this.x + that.x,
		this.y + that.y,
		this.z + that.z,
	)

	inline operator fun minus(that: Vector3) = Vector3(
		this.x - that.x,
		this.y - that.y,
		this.z - that.z,
	)

	/**
	 * computes the dot product of this vector with that vector
	 * @param that the vector with which to be dotted
	 * @return the dot product
	 **/
	inline infix fun dot(that: Vector3) = this.x * that.x + this.y * that.y + this.z * that.z

	/**
	 * computes the cross product of this vector with that vector
	 * @param that the vector with which to be crossed
	 * @return the cross product
	 **/
	inline infix fun cross(that: Vector3) = Vector3(
		this.y * that.z - this.z * that.y,
		this.z * that.x - this.x * that.z,
		this.x * that.y - this.y * that.x,
	)

	inline infix fun hadamard(that: Vector3) = Vector3(
		this.x * that.x,
		this.y * that.y,
		this.z * that.z,
	)

	/**
	 * computes the square of the length of this vector
	 * @return the length squared
	 **/
	inline fun lenSq() = x * x + y * y + z * z

	/**
	 * computes the length of this vector
	 * @return the length
	 **/
	inline fun len() = sqrt(x * x + y * y + z * z)

	/**
	 * @return the normalized vector
	 **/
	inline fun unit(): Vector3 {
		val m = len()
		val d = if (m == 0f) 1f else m
		return Vector3(x / d, y / d, z / d)
	}

	inline operator fun times(that: Float) = Vector3(
		this.x * that,
		this.y * that,
		this.z * that,
	)

	// computes division of this vector3 by a float
	inline operator fun div(that: Float) = Vector3(
		this.x / that,
		this.y / that,
		this.z / that,
	)

	/**
	 * computes the angle between this vector with that vector
	 * @param that the vector to which the angle is computed
	 * @return the angle
	 **/
	fun angleTo(that: Vector3): Float = atan2(this.cross(that).len(), this.dot(that))

	fun isNear(other: Vector3, maxError: Float = 1e-6f) = abs(x - other.x) <= maxError && abs(y - other.y) <= maxError && abs(z - other.z) <= maxError
}

inline operator fun Float.times(that: Vector3): Vector3 = that * this
