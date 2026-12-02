package main

import (
	"errors"
	"runtime/debug"
)

const rdkModulePath = "go.viam.com/rdk"

var errNoRdkDependency = errors.New("build info names no " + rdkModulePath + " dependency")

// rdkVersion reads the go.viam.com/rdk version this binary was built against.
func rdkVersion() (string, error) {
	buildInfo, ok := debug.ReadBuildInfo()
	if !ok {
		return "", errNoRdkDependency
	}
	for _, dependency := range buildInfo.Deps {
		if dependency.Path == rdkModulePath {
			return dependency.Version, nil
		}
	}
	return "", errNoRdkDependency
}
