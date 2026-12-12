import 'web-audio-test-api';

import React from 'react';
import configureStore from 'redux-mock-store';
import {mount} from 'enzyme';
import {LoadingState} from '../../../src/reducers/project-state';
import VM from 'openblock-vm';

import projectSaverHOC from '../../../src/lib/project-saver-hoc.jsx';

describe('projectSaverHOC', () => {
    const mockStore = configureStore();
    let store;
    let vm;

    beforeEach(() => {
        store = mockStore({
            scratchGui: {
                projectChanged: false,
                projectState: {},
                projectTitle: 'OpenBlock Project',
                timeout: {
                    autoSaveTimeoutId: null
                }
            },
            locales: {
                locale: 'en'
            },
            session: {
                session: {
                    user: {}
                }
            }
        });
        vm = new VM();
        jest.useFakeTimers();
    });

    test('if canSave becomes true when showing a project with an id, project will be saved', () => {
        const mockedUpdateProject = jest.fn();
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const mounted = mount(
            <WrappedComponent
                isShowingWithId
                canSave={false}
                isCreatingNew={false}
                isShowingSaveable={false} // set explicitly because it relies on ownProps.canSave
                isShowingWithoutId={false}
                isUpdating={false}
                loadingState={LoadingState.SHOWING_WITH_ID}
                store={store}
                vm={vm}
                onAutoUpdateProject={mockedUpdateProject}
            />
        );
        mounted.setProps({
            canSave: true,
            isShowingSaveable: true
        });
        expect(mockedUpdateProject).toHaveBeenCalled();
    });

    test('if canSave is already true and we show a project with an id, project will NOT be saved', () => {
        const mockedSaveProject = jest.fn();
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const mounted = mount(
            <WrappedComponent
                canSave
                isCreatingNew={false}
                isShowingWithId={false}
                isShowingWithoutId={false}
                isUpdating={false}
                loadingState={LoadingState.LOADING_VM_WITH_ID}
                store={store}
                vm={vm}
                onAutoUpdateProject={mockedSaveProject}
            />
        );
        mounted.setProps({
            canSave: true,
            isShowingWithId: true,
            loadingState: LoadingState.SHOWING_WITH_ID
        });
        expect(mockedSaveProject).not.toHaveBeenCalled();
    });

    test('if canSave is false when showing a project without an id, project will NOT be created', () => {
        const mockedCreateProject = jest.fn();
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const mounted = mount(
            <WrappedComponent
                isShowingWithoutId
                canSave={false}
                isCreatingNew={false}
                isShowingWithId={false}
                isUpdating={false}
                loadingState={LoadingState.LOADING_VM_NEW_DEFAULT}
                store={store}
                vm={vm}
                onCreateProject={mockedCreateProject}
            />
        );
        mounted.setProps({
            isShowingWithoutId: true,
            loadingState: LoadingState.SHOWING_WITHOUT_ID
        });
        expect(mockedCreateProject).not.toHaveBeenCalled();
    });

    test('if canCreateNew becomes true while an unchanged new project is shown, it will NOT be created', () => {
        const mockedCreateProject = jest.fn();
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const mounted = mount(
            <WrappedComponent
                isShowingWithoutId
                canCreateNew={false}
                isCreatingNew={false}
                isShowingWithId={false}
                isUpdating={false}
                loadingState={LoadingState.SHOWING_WITHOUT_ID}
                projectChanged={false}
                store={store}
                vm={vm}
                onCreateProject={mockedCreateProject}
            />
        );
        mounted.setProps({
            canCreateNew: true
        });
        expect(mockedCreateProject).not.toHaveBeenCalled();
    });

    test('if canCreateNew becomes true when showing a changed project without an id, project will be created', () => {
        const mockedCreateProject = jest.fn();
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const mounted = mount(
            <WrappedComponent
                isShowingWithoutId
                canCreateNew={false}
                isCreatingNew={false}
                isShowingWithId={false}
                isUpdating={false}
                loadingState={LoadingState.SHOWING_WITHOUT_ID}
                projectChanged
                store={store}
                vm={vm}
                onCreateProject={mockedCreateProject}
            />
        );
        mounted.setProps({
            canCreateNew: true
        });
        expect(mockedCreateProject).toHaveBeenCalled();
    });

    test('if canCreateNew is true and we show a new project, it will be created only once it is changed', () => {
        const mockedCreateProject = jest.fn();
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const mounted = mount(
            <WrappedComponent
                canCreateNew
                isCreatingNew={false}
                isShowingWithId={false}
                isShowingWithoutId={false}
                isUpdating={false}
                loadingState={LoadingState.LOADING_VM_NEW_DEFAULT}
                projectChanged={false}
                store={store}
                vm={vm}
                onCreateProject={mockedCreateProject}
            />
        );
        mounted.setProps({
            isShowingWithoutId: true,
            loadingState: LoadingState.SHOWING_WITHOUT_ID
        });
        expect(mockedCreateProject).not.toHaveBeenCalled();
        mounted.setProps({
            projectChanged: true
        });
        expect(mockedCreateProject).toHaveBeenCalledTimes(1);
        mounted.setProps({
            loadingState: LoadingState.SHOWING_WITHOUT_ID
        });
        expect(mockedCreateProject).toHaveBeenCalledTimes(1);
    });

    test('if we enter creating new state, vm project should be requested', () => {
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const mockedStoreProject = jest.fn(() => Promise.resolve());
        // The first wrapper is redux's Connect HOC
        WrappedComponent.WrappedComponent.prototype.storeProject = mockedStoreProject;
        const mounted = mount(
            <WrappedComponent
                canSave
                isCreatingCopy={false}
                isCreatingNew={false}
                isRemixing={false}
                isShowingWithId={false}
                isShowingWithoutId={false}
                isUpdating={false}
                loadingState={LoadingState.LOADING_VM_NEW_DEFAULT}
                reduxProjectId={'100'}
                store={store}
                vm={vm}
            />
        );
        mounted.setProps({
            isCreatingNew: true,
            loadingState: LoadingState.CREATING_NEW
        });
        expect(mockedStoreProject).toHaveBeenCalled();
    });

    test('creating a new project sends the current title', () => {
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const mockedStoreProject = jest.fn(() => Promise.resolve());
        WrappedComponent.WrappedComponent.prototype.storeProject = mockedStoreProject;
        const mounted = mount(
            <WrappedComponent
                isCreatingNew={false}
                isShowingWithoutId
                loadingState={LoadingState.SHOWING_WITHOUT_ID}
                reduxProjectTitle="我的小游戏"
                store={store}
                vm={vm}
            />
        );
        mounted.setProps({
            isCreatingNew: true,
            loadingState: LoadingState.CREATING_NEW
        });
        expect(mockedStoreProject).toHaveBeenCalledWith(null, {title: '我的小游戏'});
    });

    test('if we enter remixing state, vm project should be requested, and alert should show', () => {
        const mockedShowCreatingRemixAlert = jest.fn();
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const mockedStoreProject = jest.fn(() => Promise.resolve());
        // The first wrapper is redux's Connect HOC
        WrappedComponent.WrappedComponent.prototype.storeProject = mockedStoreProject;
        const mounted = mount(
            <WrappedComponent
                canSave
                isCreatingCopy={false}
                isCreatingNew={false}
                isRemixing={false}
                isShowingWithId={false}
                isShowingWithoutId={false}
                isUpdating={false}
                loadingState={LoadingState.SHOWING_WITH_ID}
                reduxProjectId={'100'}
                store={store}
                vm={vm}
                onShowCreatingRemixAlert={mockedShowCreatingRemixAlert}
            />
        );
        mounted.setProps({
            isRemixing: true,
            loadingState: LoadingState.REMIXING
        });
        expect(mockedStoreProject).toHaveBeenCalled();
        expect(mockedShowCreatingRemixAlert).toHaveBeenCalled();
    });

    test('if we enter creating copy state, vm project should be requested, and alert should show', () => {
        const mockedShowCreatingCopyAlert = jest.fn();
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const mockedStoreProject = jest.fn(() => Promise.resolve());
        // The first wrapper is redux's Connect HOC
        WrappedComponent.WrappedComponent.prototype.storeProject = mockedStoreProject;
        const mounted = mount(
            <WrappedComponent
                canSave
                isCreatingCopy={false}
                isCreatingNew={false}
                isRemixing={false}
                isShowingWithId={false}
                isShowingWithoutId={false}
                isUpdating={false}
                loadingState={LoadingState.SHOWING_WITH_ID}
                reduxProjectId={'100'}
                store={store}
                vm={vm}
                onShowCreatingCopyAlert={mockedShowCreatingCopyAlert}
            />
        );
        mounted.setProps({
            isCreatingCopy: true,
            loadingState: LoadingState.CREATING_COPY
        });
        expect(mockedStoreProject).toHaveBeenCalled();
        expect(mockedShowCreatingCopyAlert).toHaveBeenCalled();
    });

    test('if we enter updating/saving state, vm project should be requested', () => {
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const mockedStoreProject = jest.fn(() => Promise.resolve());
        // The first wrapper is redux's Connect HOC
        WrappedComponent.WrappedComponent.prototype.storeProject = mockedStoreProject;
        const mounted = mount(
            <WrappedComponent
                canSave
                isCreatingNew={false}
                isShowingWithId={false}
                isShowingWithoutId={false}
                isUpdating={false}
                loadingState={LoadingState.LOADING_VM_WITH_ID}
                reduxProjectId={'100'}
                store={store}
                vm={vm}
            />
        );
        mounted.setProps({
            isUpdating: true,
            loadingState: LoadingState.MANUAL_UPDATING
        });
        expect(mockedStoreProject).toHaveBeenCalled();
    });

    test('if we are already in updating/saving state, vm project ' +
            'should NOT requested, alert should NOT show', () => {
        const mockedShowCreatingAlert = jest.fn();
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const mockedStoreProject = jest.fn(() => Promise.resolve());
        // The first wrapper is redux's Connect HOC
        WrappedComponent.WrappedComponent.prototype.storeProject = mockedStoreProject;
        const mounted = mount(
            <WrappedComponent
                canSave
                isUpdating
                isCreatingNew={false}
                isShowingWithId={false}
                isShowingWithoutId={false}
                loadingState={LoadingState.MANUAL_UPDATING}
                reduxProjectId={'100'}
                store={store}
                vm={vm}
                onShowCreatingAlert={mockedShowCreatingAlert}
            />
        );
        mounted.setProps({
            isUpdating: true,
            loadingState: LoadingState.AUTO_UPDATING,
            reduxProjectId: '99' // random change to force a re-render and componentDidUpdate
        });
        expect(mockedStoreProject).not.toHaveBeenCalled();
        expect(mockedShowCreatingAlert).not.toHaveBeenCalled();
    });

    test('if user saves, inline saving alert should show', () => {
        const mockedShowSavingAlert = jest.fn();
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const mounted = mount(
            <WrappedComponent
                canSave
                isShowingWithoutId
                canCreateNew={false}
                isCreatingNew={false}
                isManualUpdating={false}
                isShowingWithId={false}
                isUpdating={false}
                loadingState={LoadingState.SHOWING_WITH_ID}
                store={store}
                vm={vm}
                onShowSavingAlert={mockedShowSavingAlert}
            />
        );
        mounted.setProps({
            isManualUpdating: true,
            isUpdating: true
        });
        expect(mockedShowSavingAlert).toHaveBeenCalled();
    });

    test('if project is changed, it should autosave after interval', () => {
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const mockedAutoUpdate = jest.fn(() => Promise.resolve());
        const mounted = mount(
            <WrappedComponent
                canSave
                isShowingSaveable
                isShowingWithId
                loadingState={LoadingState.SHOWING_WITH_ID}
                store={store}
                vm={vm}
                onAutoUpdateProject={mockedAutoUpdate}
            />
        );
        mounted.setProps({
            projectChanged: true
        });
        // Fast-forward until all timers have been executed
        jest.runAllTimers();
        expect(mockedAutoUpdate).toHaveBeenCalled();
    });

    test('if project is changed several times in a row, it should only autosave once', () => {
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const mockedAutoUpdate = jest.fn(() => Promise.resolve());
        const mounted = mount(
            <WrappedComponent
                canSave
                isShowingSaveable
                isShowingWithId
                loadingState={LoadingState.SHOWING_WITH_ID}
                store={store}
                vm={vm}
                onAutoUpdateProject={mockedAutoUpdate}
            />
        );
        mounted.setProps({
            projectChanged: true,
            reduxProjectTitle: 'a'
        });
        mounted.setProps({
            projectChanged: true,
            reduxProjectTitle: 'b'
        });
        mounted.setProps({
            projectChanged: true,
            reduxProjectTitle: 'c'
        });
        // Fast-forward until all timers have been executed
        jest.runAllTimers();
        expect(mockedAutoUpdate).toHaveBeenCalledTimes(1);
    });

    test('if project is not changed, it should not autosave after interval', () => {
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const mockedAutoUpdate = jest.fn(() => Promise.resolve());
        const mounted = mount(
            <WrappedComponent
                canSave
                isShowingSaveable
                isShowingWithId
                loadingState={LoadingState.SHOWING_WITH_ID}
                store={store}
                vm={vm}
                onAutoUpdateProject={mockedAutoUpdate}
            />
        );
        mounted.setProps({
            projectChanged: false
        });
        // Fast-forward until all timers have been executed
        jest.runAllTimers();
        expect(mockedAutoUpdate).not.toHaveBeenCalled();
    });

    test('when starting to remix, onRemixing should be called with param true', () => {
        const mockedOnRemixing = jest.fn();
        const mockedStoreProject = jest.fn(() => Promise.resolve());
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        WrappedComponent.WrappedComponent.prototype.storeProject = mockedStoreProject;
        const mounted = mount(
            <WrappedComponent
                isRemixing={false}
                store={store}
                vm={vm}
                onRemixing={mockedOnRemixing}
            />
        );
        mounted.setProps({
            isRemixing: true
        });
        expect(mockedOnRemixing).toHaveBeenCalledWith(true);
    });

    test('when starting to remix, onRemixing should be called with param false', () => {
        const mockedOnRemixing = jest.fn();
        const mockedStoreProject = jest.fn(() => Promise.resolve());
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        WrappedComponent.WrappedComponent.prototype.storeProject = mockedStoreProject;
        const mounted = mount(
            <WrappedComponent
                isRemixing
                store={store}
                vm={vm}
                onRemixing={mockedOnRemixing}
            />
        );
        mounted.setProps({
            isRemixing: false
        });
        expect(mockedOnRemixing).toHaveBeenCalledWith(false);
    });

    test('uses onSetProjectThumbnailer on mount/unmount', () => {
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const setThumb = jest.fn();
        const mounted = mount(
            <WrappedComponent
                store={store}
                vm={vm}
                onSetProjectThumbnailer={setThumb}
            />
        );
        // Set project thumbnailer should be called on mount
        expect(setThumb).toHaveBeenCalledTimes(1);

        // And it should not pass that function on to wrapped element
        expect(mounted.find(Component).props().onSetProjectThumbnailer).toBeUndefined();

        // Unmounting should call it again with null
        mounted.unmount();
        expect(setThumb).toHaveBeenCalledTimes(2);
        expect(setThumb.mock.calls[1][0]).toBe(null);
    });

    test('uses onSetProjectSaver on mount/unmount', () => {
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const setSaver = jest.fn();
        const mounted = mount(
            <WrappedComponent
                store={store}
                vm={vm}
                onSetProjectSaver={setSaver}
            />
        );
        // Set project saver should be called on mount
        expect(setSaver).toHaveBeenCalledTimes(1);

        // And it should not pass that function on to wrapped element
        expect(mounted.find(Component).props().onSetProjectSaver).toBeUndefined();

        // Unmounting should call it again with null
        mounted.unmount();
        expect(setSaver).toHaveBeenCalledTimes(2);
        expect(setSaver.mock.calls[1][0]).toBe(null);
    });

    describe('autosave from the platform config', () => {
        const autosaveCalls = (scratchConfig, user) => {
            window.scratchConfig = scratchConfig;
            const platformStore = mockStore({
                scratchGui: {
                    projectChanged: false,
                    projectState: {loadingState: LoadingState.SHOWING_WITH_ID, projectId: '42'},
                    projectTitle: '我的作品',
                    timeout: {autoSaveTimeoutId: null}
                },
                locales: {locale: 'zh-cn'},
                session: {session: {user}}
            });
            const Component = () => <div />;
            const WrappedComponent = projectSaverHOC(Component);
            const mockedAutoUpdate = jest.fn(() => Promise.resolve());
            const mounted = mount(
                <WrappedComponent
                    store={platformStore}
                    vm={vm}
                    onAutoUpdateProject={mockedAutoUpdate}
                />
            );
            mounted.setProps({projectChanged: true});
            jest.runAllTimers();
            mounted.unmount();
            return mockedAutoUpdate;
        };

        afterEach(() => {
            delete window.scratchConfig;
        });

        test('scratchConfig.autosave turns autosave on for a logged-in editor', () => {
            expect(autosaveCalls({autosave: true, canSave: true}, {username: 'student1'})).toHaveBeenCalled();
        });

        test('read-only views, the player, anonymous users and the off switch do not autosave', () => {
            expect(autosaveCalls({autosave: true, canSave: false}, {username: 'student1'})).not.toHaveBeenCalled();
            expect(autosaveCalls({autosave: true, isPlayerOnly: true}, {username: 'student1'})).not.toHaveBeenCalled();
            expect(autosaveCalls({autosave: true}, {username: ''})).not.toHaveBeenCalled();
            expect(autosaveCalls({autosave: false, canSave: true}, {username: 'student1'})).not.toHaveBeenCalled();
        });

        test('the autosave interval can be set through scratchConfig', () => {
            window.scratchConfig = {autoSaveIntervalSecs: 60};
            const Component = () => <div />;
            const WrappedComponent = projectSaverHOC(Component);
            const mockedAutoUpdate = jest.fn(() => Promise.resolve());
            const mounted = mount(
                <WrappedComponent
                    isShowingSaveable
                    isShowingWithId
                    loadingState={LoadingState.SHOWING_WITH_ID}
                    store={store}
                    vm={vm}
                    onAutoUpdateProject={mockedAutoUpdate}
                />
            );
            mounted.setProps({projectChanged: true});
            const advance = jest.advanceTimersByTime || jest.runTimersToTime;
            advance(59 * 1000);
            expect(mockedAutoUpdate).not.toHaveBeenCalled();
            advance(1000);
            expect(mockedAutoUpdate).toHaveBeenCalled();
            mounted.unmount();
        });
    });

    test('after a failed save it tries again after the interval', () => {
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const mockedAutoUpdate = jest.fn(() => Promise.resolve());
        const mounted = mount(
            <WrappedComponent
                isShowingSaveable
                isShowingWithId
                isUpdating
                projectChanged
                loadingState={LoadingState.AUTO_UPDATING}
                store={store}
                vm={vm}
                onAutoUpdateProject={mockedAutoUpdate}
            />
        );
        mounted.setProps({isUpdating: false, loadingState: LoadingState.SHOWING_WITH_ID});
        jest.runAllTimers();
        expect(mockedAutoUpdate).toHaveBeenCalled();
    });

    describe('saveIfChanged (called by the platform before leaving the editor)', () => {
        const mountSaver = props => {
            const Component = () => <div />;
            const WrappedComponent = projectSaverHOC(Component);
            let mounted = null;
            // 和真的 storeProject 一样：存完（途中没有新改动）作品就不再是「有改动」
            const mockedStoreProject = jest.fn(() => {
                mounted.setProps({projectChanged: false});
                return Promise.resolve({id: 42});
            });
            WrappedComponent.WrappedComponent.prototype.storeProject = mockedStoreProject;
            mounted = mount(
                <WrappedComponent
                    isShowingWithId
                    loadingState={LoadingState.SHOWING_WITH_ID}
                    reduxProjectId="42"
                    store={store}
                    vm={vm}
                    {...props}
                />
            );
            return {mounted, mockedStoreProject};
        };

        test('saves unsaved changes of a saved project right away', async () => {
            const {mounted, mockedStoreProject} = mountSaver({isShowingSaveableOnLeave: true, projectChanged: true});
            await expect(window.scratch.saveIfChanged()).resolves.toBe(true);
            expect(mockedStoreProject).toHaveBeenCalledWith('42');
            mounted.unmount();
        });

        test('still saves when autosave is switched off in the platform settings', async () => {
            window.scratchConfig = {autosave: false, canSave: true};
            const platformStore = mockStore({
                scratchGui: {
                    projectChanged: false,
                    projectState: {loadingState: LoadingState.SHOWING_WITH_ID, projectId: '42'},
                    projectTitle: '我的作品',
                    timeout: {autoSaveTimeoutId: null}
                },
                locales: {locale: 'zh-cn'},
                session: {session: {user: {username: 'student1'}}}
            });
            const {mounted, mockedStoreProject} = mountSaver({projectChanged: true, store: platformStore});
            await expect(window.scratch.saveIfChanged()).resolves.toBe(true);
            expect(mockedStoreProject).toHaveBeenCalledWith('42');
            mounted.unmount();
            delete window.scratchConfig;
        });

        test('does nothing without changes or when the project cannot be saved', async () => {
            const unchanged = mountSaver({isShowingSaveableOnLeave: true, projectChanged: false});
            await expect(window.scratch.saveIfChanged()).resolves.toBe(false);
            expect(unchanged.mockedStoreProject).not.toHaveBeenCalled();
            unchanged.mounted.unmount();

            const readOnly = mountSaver({isShowingSaveableOnLeave: false, projectChanged: true});
            await expect(window.scratch.saveIfChanged()).resolves.toBe(false);
            expect(readOnly.mockedStoreProject).not.toHaveBeenCalled();
            readOnly.mounted.unmount();
        });

        test('if the save fails, autosave is scheduled again', async () => {
            const setTimeoutId = jest.fn();
            const {mounted, mockedStoreProject} = mountSaver({
                isShowingSaveable: true,
                isShowingSaveableOnLeave: true,
                projectChanged: true,
                setAutoSaveTimeoutId: setTimeoutId
            });
            mockedStoreProject.mockImplementation(() => Promise.reject(new Error('offline')));
            let error = null;
            try {
                await window.scratch.saveIfChanged();
            } catch (e) {
                error = e;
            }
            expect(error && error.message).toBe('offline');
            expect(setTimeoutId).toHaveBeenCalled();
            mounted.unmount();
        });

        test('is removed when the editor unmounts', () => {
            const {mounted} = mountSaver({});
            expect(typeof window.scratch.saveIfChanged).toBe('function');
            mounted.unmount();
            expect(window.scratch.saveIfChanged).toBeUndefined();
        });

        test('saves once more when the project was edited while the first save was in flight', async () => {
            const {mounted, mockedStoreProject} = mountSaver({isShowingSaveableOnLeave: true, projectChanged: true});
            // 第一遍存完作品仍是「有改动」（途中又改了），第二遍存完才干净
            mockedStoreProject
                .mockImplementationOnce(() => Promise.resolve({id: 42}))
                .mockImplementationOnce(() => {
                    mounted.setProps({projectChanged: false});
                    return Promise.resolve({id: 42});
                });
            await expect(window.scratch.saveIfChanged()).resolves.toBe(true);
            expect(mockedStoreProject).toHaveBeenCalledTimes(2);
            mounted.unmount();
        });

        test('after two rounds with edits still coming it does not claim the project is saved', async () => {
            const setTimeoutId = jest.fn();
            const {mounted, mockedStoreProject} = mountSaver({
                isShowingSaveable: true,
                isShowingSaveableOnLeave: true,
                projectChanged: true,
                setAutoSaveTimeoutId: setTimeoutId
            });
            // 存 A 的时候改成 B，补存 B 的时候又改成 C：C 没存上，作品仍是「有改动」
            mockedStoreProject.mockImplementation(() => Promise.resolve({id: 42}));
            let error = null;
            try {
                await window.scratch.saveIfChanged();
            } catch (e) {
                error = e;
            }
            expect(error && error.code).toBe('changed-while-saving');
            expect(mockedStoreProject).toHaveBeenCalledTimes(2);
            // 留在编辑器里的话，自动保存接着排
            expect(setTimeoutId).toHaveBeenCalled();
            mounted.unmount();
        });

        // 新作品第一次创建没成功（断网等）：作品有改动、但还没有编号
        const mountUncreated = storeImplementation => {
            const Component = () => <div />;
            const WrappedComponent = projectSaverHOC(Component);
            const mockedStoreProject = jest.fn(storeImplementation);
            WrappedComponent.WrappedComponent.prototype.storeProject = mockedStoreProject;
            const calls = {alerts: [], errors: [], created: []};
            let mounted = null;
            // 假的 redux：状态机进「正在创建」、建好以后带上编号
            const onCreateProject = jest.fn(() => mounted.setProps({
                isCreatingNew: true,
                isShowingWithoutId: false,
                loadingState: LoadingState.CREATING_NEW
            }));
            const onCreatedProject = jest.fn(id => {
                calls.created.push(id);
                mounted.setProps({
                    isCreatingNew: false,
                    isShowingWithId: true,
                    isShowingSaveableOnLeave: true,
                    loadingState: LoadingState.SHOWING_WITH_ID,
                    projectChanged: false,
                    reduxProjectId: id
                });
            });
            const onProjectError = jest.fn(err => {
                calls.errors.push(err);
                mounted.setProps({
                    isCreatingNew: false,
                    isShowingWithoutId: true,
                    loadingState: LoadingState.SHOWING_WITHOUT_ID
                });
            });
            const onShowAlert = jest.fn(alert => calls.alerts.push(alert));
            mounted = mount(
                <WrappedComponent
                    canCreateNew
                    isShowingWithoutId
                    projectChanged
                    isCreatingNew={false}
                    isShowingWithId={false}
                    loadingState={LoadingState.SHOWING_WITHOUT_ID}
                    reduxProjectTitle="我的小游戏"
                    store={store}
                    vm={vm}
                    onCreateProject={onCreateProject}
                    onCreatedProject={onCreatedProject}
                    onProjectError={onProjectError}
                    onShowAlert={onShowAlert}
                />
            );
            return {mounted, mockedStoreProject, onCreateProject, calls};
        };

        test('creates a changed project that has no id yet (its first creation failed)', async () => {
            const {mounted, mockedStoreProject, onCreateProject, calls} =
                mountUncreated(() => Promise.resolve({id: 77}));
            await expect(window.scratch.saveIfChanged()).resolves.toBe(true);
            expect(onCreateProject).toHaveBeenCalledTimes(1);
            expect(mockedStoreProject).toHaveBeenCalledTimes(1);
            expect(mockedStoreProject).toHaveBeenCalledWith(null, {title: '我的小游戏'});
            expect(calls.created).toEqual(['77']);
            mounted.unmount();
        });

        test('rejects when the project still cannot be created, so the platform can warn', async () => {
            const {mounted, onCreateProject, calls} =
                mountUncreated(() => Promise.reject(new Error('offline')));
            let error = null;
            try {
                await window.scratch.saveIfChanged();
            } catch (e) {
                error = e;
            }
            expect(error && error.message).toBe('offline');
            expect(onCreateProject).toHaveBeenCalledTimes(1);
            expect(calls.alerts).toEqual(['creatingError']);
            expect(calls.created).toEqual([]);
            mounted.unmount();
        });

        test('does not create an unchanged new project', async () => {
            const {mounted, onCreateProject} = mountUncreated(() => Promise.resolve({id: 77}));
            mounted.setProps({projectChanged: false});
            await expect(window.scratch.saveIfChanged()).resolves.toBe(false);
            expect(onCreateProject).not.toHaveBeenCalled();
            mounted.unmount();
        });
    });

    describe('edits made while a save is in flight', () => {
        // 真的 storeProject：取快照 → 传素材 → 传作品（这里由用例决定什么时候「传完」）
        const mountSaving = props => {
            const Component = () => <div />;
            const WrappedComponent = projectSaverHOC(Component);
            const onSetProjectUnchanged = jest.fn();
            let finishUpload = null;
            const onUpdateProjectData = jest.fn(() => new Promise(resolve => {
                finishUpload = () => resolve({id: 42});
            }));
            const mounted = mount(
                <WrappedComponent
                    isShowingWithId
                    projectChanged
                    loadingState={LoadingState.SHOWING_WITH_ID}
                    reduxProjectId="42"
                    store={store}
                    vm={vm}
                    onSetProjectUnchanged={onSetProjectUnchanged}
                    onUpdateProjectData={onUpdateProjectData}
                    {...props}
                />
            );
            const saver = mounted.find('ProjectSaverComponent').instance();
            const startSave = async () => {
                const saving = saver.storeProject('42');
                // 素材（这里没有）传完以后才发作品
                await Promise.resolve();
                await Promise.resolve();
                expect(onUpdateProjectData).toHaveBeenCalledTimes(1);
                return saving;
            };
            return {mounted, onSetProjectUnchanged, onUpdateProjectData, startSave, finishUpload: () => finishUpload()};
        };

        test('a save with no edits in between marks the project unchanged', async () => {
            const {mounted, onSetProjectUnchanged, startSave, finishUpload} = mountSaving({});
            vm.runtime.emitProjectChanged(); // 保存前的改动：在快照里
            const saving = startSave();
            await Promise.resolve();
            await Promise.resolve();
            finishUpload();
            await saving;
            expect(onSetProjectUnchanged).toHaveBeenCalledTimes(1);
            mounted.unmount();
        });

        test('an edit during the save keeps the project marked as changed', async () => {
            const {mounted, onSetProjectUnchanged, startSave, finishUpload} = mountSaving({});
            const saving = startSave();
            await Promise.resolve();
            await Promise.resolve();
            vm.runtime.emitProjectChanged(); // 作品正在往服务器传，孩子又拖了一块积木
            finishUpload();
            await saving;
            expect(onSetProjectUnchanged).not.toHaveBeenCalled();

            // 下一次保存途中没有改动：这回才算存干净了
            const {onUpdateProjectData} = mounted.find('ProjectSaverComponent').props();
            let finishSecond = null;
            onUpdateProjectData.mockImplementation(() => new Promise(resolve => {
                finishSecond = () => resolve({id: 42});
            }));
            const second = mounted.find('ProjectSaverComponent').instance()
                .storeProject('42');
            await Promise.resolve();
            await Promise.resolve();
            finishSecond();
            await second;
            expect(onSetProjectUnchanged).toHaveBeenCalledTimes(1);
            mounted.unmount();
        });

        test('dragging things around in fullscreen during the save does not count as an edit', async () => {
            const {mounted, onSetProjectUnchanged, startSave, finishUpload} =
                mountSaving({shouldCountProjectChanges: false});
            const saving = startSave();
            await Promise.resolve();
            await Promise.resolve();
            vm.runtime.emitProjectChanged();
            finishUpload();
            await saving;
            expect(onSetProjectUnchanged).toHaveBeenCalledTimes(1);
            mounted.unmount();
        });

        test('stops listening to the vm when the editor unmounts', () => {
            const before = vm.listenerCount('PROJECT_CHANGED');
            const {mounted} = mountSaving({});
            expect(vm.listenerCount('PROJECT_CHANGED')).toBe(before + 1);
            mounted.unmount();
            expect(vm.listenerCount('PROJECT_CHANGED')).toBe(before);
        });
    });

    test('a new project edited while it was being created is saved again after the interval', () => {
        const Component = () => <div />;
        const WrappedComponent = projectSaverHOC(Component);
        const mockedAutoUpdate = jest.fn();
        const mockedStoreProject = jest.fn(() => new Promise(() => {}));
        WrappedComponent.WrappedComponent.prototype.storeProject = mockedStoreProject;
        const mounted = mount(
            <WrappedComponent
                isCreatingNew
                projectChanged
                isShowingSaveable={false}
                isShowingWithId={false}
                loadingState={LoadingState.CREATING_NEW}
                store={store}
                vm={vm}
                onAutoUpdateProject={mockedAutoUpdate}
            />
        );
        // 建好了，但建的途中又有改动：作品仍是「有改动」
        mounted.setProps({
            isCreatingNew: false,
            isShowingSaveable: true,
            isShowingWithId: true,
            loadingState: LoadingState.SHOWING_WITH_ID,
            reduxProjectId: '77'
        });
        jest.runAllTimers();
        expect(mockedAutoUpdate).toHaveBeenCalledTimes(1);
        mounted.unmount();
    });
});
